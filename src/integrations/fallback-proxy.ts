import type { Database } from "@/core/database";
import { parseProxy } from "@/models/proxy";
import type { ParsedProxy } from "@/models/proxy";

export type FallbackProxyPool = {
  readonly pick: () => Promise<ParsedProxy | undefined>;
  readonly markFailed: (proxy: ParsedProxy) => void;
  readonly markSuccess: (proxy: ParsedProxy) => void;
};

type ProxyRow = {
  host: string;
  port: number;
  username: string | null;
  password: string | null;
  type: string;
};

const cooldownMs = 180_000;
const cacheTtlMs = 60_000;

function toProxy(row: ProxyRow): ParsedProxy | undefined {
  const auth =
    row.username !== null && row.username !== ""
      ? `${encodeURIComponent(row.username)}:${encodeURIComponent(row.password ?? "")}@`
      : "";
  const parsed = parseProxy(`${row.type}://${auth}${row.host}:${row.port}`);
  return parsed?.ok ? parsed.proxy : undefined;
}

export function createFallbackProxyPool(sql: Database): FallbackProxyPool {
  let cached: ParsedProxy[] = [];
  let cachedAt = 0;
  const downUntil = new Map<string, number>();
  const preferred: ParsedProxy[] = [];
  let cursor = 0;

  const load = async (): Promise<ParsedProxy[]> => {
    if (cached.length > 0 && Date.now() - cachedAt < cacheTtlMs) {
      return cached;
    }
    try {
      const rows = await sql<ProxyRow[]>`
        select host, port, username, password, type
        from proxies
        where status in ('working', 'valid') and type in ('http', 'https')
        order by (ping is null), ping asc, id desc
        limit 200
      `;
      const parsed = rows
        .map(toProxy)
        .filter((proxy): proxy is ParsedProxy => proxy !== undefined);
      if (parsed.length > 0) {
        cached = parsed;
        cachedAt = Date.now();
      }
    } catch {
      void 0;
    }
    return cached;
  };

  const isAvailable = (proxy: ParsedProxy, now: number): boolean =>
    (downUntil.get(proxy.hostPort) ?? 0) <= now;

  return {
    async pick() {
      const now = Date.now();
      for (let index = 0; index < preferred.length; index += 1) {
        const candidate = preferred[index]!;
        if (isAvailable(candidate, now)) {
          return candidate;
        }
      }
      const pool = await load();
      if (pool.length === 0) {
        return undefined;
      }
      for (let step = 0; step < pool.length; step += 1) {
        cursor = (cursor + 1) % pool.length;
        const candidate = pool[cursor];
        if (!candidate) continue;
        if (isAvailable(candidate, now)) {
          return candidate;
        }
      }
      return pool[0];
    },

    markFailed(proxy) {
      downUntil.set(proxy.hostPort, Date.now() + cooldownMs);
      const index = preferred.findIndex((item) => item.hostPort === proxy.hostPort);
      if (index >= 0) {
        preferred.splice(index, 1);
      }
    },

    markSuccess(proxy) {
      downUntil.delete(proxy.hostPort);
      const index = preferred.findIndex((item) => item.hostPort === proxy.hostPort);
      if (index >= 0) {
        preferred.splice(index, 1);
      }
      preferred.unshift(proxy);
      if (preferred.length > 8) {
        preferred.length = 8;
      }
    },
  };
}