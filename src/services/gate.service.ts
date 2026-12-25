import { AppError } from "@/core/errors";
import { formatTimetaken, parseGateIdentifier, proxyHost } from "@/models/gate";
import type { GateResponse } from "@/models/gate";
import { parseCard } from "@/models/card";
import { parseProxy } from "@/models/proxy";
import type { GateRepository } from "@/repositories/gate.repository";
import type { GateResponseRepository } from "@/repositories/gate-response.repository";
import type { GateInfo, GateResult } from "@/models/gate";
import type { BinLookup } from "@/integrations/bin-lookup";
import type { HitNotifier } from "@/integrations/hit-notifier";
import type { FallbackProxyPool } from "@/integrations/fallback-proxy";
import type { ParsedProxy } from "@/models/proxy";

export type GateService = {
  readonly check: (identifier: string, cc: string, proxy?: string) => Promise<GateResponse>;
  readonly listResponses: (gateName: string) => GateResponse[];
  readonly listGates: () => Promise<readonly GateInfo[]>;
};

const transientAttempts = 3;
const transientDelayMs = 350;
const fallbackAttempts = 4;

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

function isBlockedDirect(response: string): boolean {
  const normalized = response.toUpperCase();
  return (
    normalized.includes("SESSION LOOKUP FAILED") ||
    normalized.includes("ADD TO CART FAILED") ||
    normalized.includes("CHECKOUT UNAVAILABLE") ||
    normalized.includes("CHECKOUT PAGE UNAVAILABLE") ||
    normalized.includes("SITE_UNREACHABLE") ||
    normalized.includes("(403)") ||
    normalized.includes("(429)")
  );
}

function isProxyError(response: string): boolean {
  const normalized = response.toUpperCase();
  return (
    normalized.includes("PROXY AUTHENTICATION REQUIRED") ||
    normalized.includes("PROXY REJECTED") ||
    normalized.includes("FAILED TO CONNECT") ||
    normalized.includes("REQUEST TIMEOUT") ||
    normalized.includes("PROXY DEAD") ||
    normalized.includes("PROXY_ERROR")
  );
}

function sleep(milliseconds: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, milliseconds));
}

const fallbackBudgetMs = 45_000;
const gateTimeoutMs = 60_000;
const adyenTimeoutMs = 30_000;

function overBudget(startedAt: number): boolean {
  return performance.now() - startedAt > fallbackBudgetMs;
}

function remainingBudget(startedAt: number): number {
  return Math.max(0, fallbackBudgetMs - (performance.now() - startedAt));
}

function withTimeout<T>(promise: Promise<T>, milliseconds: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error("REQUEST TIMEOUT")), milliseconds);
  });
  return Promise.race([promise, timeout]).finally(() => {
    if (timer !== undefined) clearTimeout(timer);
  });
}

export function createGateService(
  gateRepository: GateRepository,
  responseRepository: GateResponseRepository,
  bins: BinLookup,
  hits: HitNotifier,
  fallbackPool?: FallbackProxyPool,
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
      const customProxy: ParsedProxy | undefined = proxyResult?.ok ? proxyResult.proxy : undefined;

      const binPromise = bins.find(cardResult.card.number.slice(0, 6));
      const timeoutMs = gateName === "adyen" ? adyenTimeoutMs : gateTimeoutMs;

      const runGate = async (active: ParsedProxy | undefined): Promise<GateResult> => {
        const attemptBudget = () => Math.min(timeoutMs, remainingBudget(startedAt));
        const runOnce = async (): Promise<GateResult> => {
          const budget = attemptBudget();
          if (budget <= 0) {
            return { status: "error", response: "REQUEST TIMEOUT" };
          }
          try {
            return await withTimeout(
              gate.check({
                cc,
                card: cardResult.card,
                proxy: active?.url,
                parsedProxy: active,
                fetch,
              }),
              budget,
            );
          } catch (error) {
            return { status: "error", response: error instanceof Error ? error.message : "REQUEST TIMEOUT" };
          }
        };
        let outcome = await runOnce();
        for (
          let attempt = 1;
          attempt < transientAttempts &&
          outcome.status === "error" &&
          isTransient(outcome.response) &&
          remainingBudget(startedAt) > 5_000;
          attempt += 1
        ) {
          await sleep(transientDelayMs * attempt);
          outcome = await runOnce();
        }
        return outcome;
      };

      let activeProxy: ParsedProxy | undefined = customProxy;
      let result: GateResult;

      if (customProxy !== undefined) {
        result = await runGate(customProxy);
      } else if (fallbackPool !== undefined) {
        activeProxy = fallbackPool.pick();
        result = await runGate(activeProxy);
        for (let attempt = 0; attempt < fallbackAttempts; attempt += 1) {
          if (overBudget(startedAt)) break;
          if (!(isProxyError(result.response) || isBlockedDirect(result.response))) break;
          if (activeProxy !== undefined) {
            fallbackPool.markFailed(activeProxy);
          }
          const next = fallbackPool.pick();
          if (next === undefined) break;
          activeProxy = next;
          result = await runGate(activeProxy);
          if (!(isProxyError(result.response) || isBlockedDirect(result.response))) {
            fallbackPool.markSuccess(activeProxy);
            break;
          }
        }
      } else {
        result = await runGate(undefined);
      }
      const timetaken = formatTimetaken(performance.now() - startedAt);
      const bin = await binPromise;

      const response: GateResponse = {
        cc,
        response: result.response,
        status: result.status,
        ip: activeProxy?.hostPort ?? "direct",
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
