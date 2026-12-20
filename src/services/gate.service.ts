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

      const result = await gate.check({
        cc,
        card: cardResult.card,
        proxy,
        parsedProxy: proxyResult?.ok ? proxyResult.proxy : undefined,
        fetch,
      });
      const timetaken = formatTimetaken(performance.now() - startedAt);
      const bin = await bins.find(cardResult.card.number.slice(0, 6));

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
