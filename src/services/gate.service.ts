import { AppError } from "@/core/errors";
import { formatTimetaken, parseGateIdentifier, proxyHost } from "@/models/gate";
import type { GateResponse } from "@/models/gate";
import { parseCard } from "@/models/card";
import { parseProxy } from "@/models/proxy";
import type { GateRepository } from "@/repositories/gate.repository";
import type { GateResponseRepository } from "@/repositories/gate-response.repository";
import type { GateInfo } from "@/models/gate";
import type { BinLookup } from "@/integrations/bin-lookup";
import type { HitNotifier } from "@/integrations/hit-notifier";

export type GateService = {
  readonly check: (identifier: string, cc: string, proxy?: string) => Promise<GateResponse>;
  readonly listResponses: (gateName: string) => GateResponse[];
  readonly listGates: () => Promise<readonly GateInfo[]>;
};

const transientAttempts = 3;
const transientDelayMs = 350;

function isTransient(response: string): boolean {
  const normalized = response.toUpperCase();
  return (
    normalized.includes("GATE REQUEST FAILED") ||
    normalized.includes("ADD TO CART FAILED") ||
    normalized.includes("PROCESSING_UNKNOWN") ||
    normalized.includes("PROCESSING_STUCK") ||
    normalized.includes("SESSION_TOKEN_EMPTY") ||
    normalized.includes("CHECKOUT PAGE UNAVAILABLE") ||
    normalized.includes("SITE_UNREACHABLE") ||
    normalized.includes("INVALID PAYMENT METHOD RESPONSE") ||
    normalized.includes("INVALID CHECKOUT RESPONSE") ||
    normalized.includes("INVALID SUBSCRIPTION RESPONSE")
  );
}

function sleep(milliseconds: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, milliseconds));
}

export function createGateService(
  gateRepository: GateRepository,
  responseRepository: GateResponseRepository,
  bins: BinLookup,
  hits: HitNotifier,
): GateService {
  return {
    async check(identifier, cc, proxy) {
      const { gateName, variant } = parseGateIdentifier(identifier);
      const gate = await gateRepository.loadGate(gateName, variant);
      if (!gate) {
        throw new AppError("NOT_FOUND", `Gate ${identifier} not found`);
      }

      const startedAt = performance.now();

      const cardResult = parseCard(cc);
      if (!cardResult.ok) {
        const response: GateResponse = {
          cc,
          response: cardResult.error,
          status: "error",
          ip: proxyHost(proxy) ?? "direct",
          timetaken: formatTimetaken(performance.now() - startedAt),
        };
        responseRepository.append(gateName, response);
        return response;
      }

      const proxyResult = parseProxy(proxy);
      if (proxyResult && !proxyResult.ok) {
        const response: GateResponse = {
          cc,
          response: proxyResult.error,
          status: "error",
          ip: "direct",
          timetaken: formatTimetaken(performance.now() - startedAt),
        };
        responseRepository.append(gateName, response);
        return response;
      }

      const binPromise = bins.find(cardResult.card.number.slice(0, 6));

      let result = await gate.check({
        cc,
        card: cardResult.card,
        proxy,
        parsedProxy: proxyResult?.ok ? proxyResult.proxy : undefined,
        fetch,
      });
      for (
        let attempt = 1;
        attempt < transientAttempts && result.status === "error" && isTransient(result.response);
        attempt += 1
      ) {
        await sleep(transientDelayMs * attempt);
        result = await gate.check({
          cc,
          card: cardResult.card,
          proxy,
          parsedProxy: proxyResult?.ok ? proxyResult.proxy : undefined,
          fetch,
        });
      }
      const timetaken = formatTimetaken(performance.now() - startedAt);
      const bin = await binPromise;

      const response: GateResponse = {
        cc,
        response: result.response,
        status: result.status,
        ip: proxyResult?.ok ? proxyResult.proxy.hostPort : "direct",
        timetaken,
        bin,
      };
      responseRepository.append(gateName, response);
      if (result.notify !== false) {
        hits.notify({
          cc,
          status: response.status,
          response: response.response,
          gateId: `${gateName}-${variant}`,
          timetaken: response.timetaken,
          bin,
        });
      }
      return response;
    },
    listResponses(gateName) {
      return responseRepository.list(gateName);
    },

    listGates() {
      return gateRepository.listGates();
    },
  };
}
