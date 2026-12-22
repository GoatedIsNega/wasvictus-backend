import { Impit } from "impit";

export type ProxyCheckResult = {
  readonly ok: boolean;
  readonly ip: string;
  readonly latencyMs: number;
};

export type ProxyChecker = {
  readonly check: (proxyUrl: string) => Promise<ProxyCheckResult>;
};

const endpoint = "https://api.ipify.org?format=json";
const timeoutMs = 12_000;

export function createProxyChecker(): ProxyChecker {
  return {
    async check(proxyUrl) {
      const startedAt = performance.now();
      try {
        const client = new Impit({ browser: "chrome", proxyUrl, timeout: timeoutMs });
        const response = await client.fetch(endpoint, {
          headers: { accept: "application/json" },
        });
        if (response.status !== 200) {
          return { ok: false, ip: "", latencyMs: 0 };
        }
        const payload = (await response.json()) as unknown;
        const ip =
          payload && typeof payload === "object" && !Array.isArray(payload)
            ? (payload as Record<string, unknown>).ip
            : undefined;
        if (typeof ip !== "string" || !ip) {
          return { ok: false, ip: "", latencyMs: 0 };
        }
        return { ok: true, ip, latencyMs: Math.round(performance.now() - startedAt) };
      } catch {
        return { ok: false, ip: "", latencyMs: 0 };
      }
    },
  };
}