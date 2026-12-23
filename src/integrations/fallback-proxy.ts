import type { Database } from "@/core/database";
import { parseProxy } from "@/models/proxy";
import type { ParsedProxy } from "@/models/proxy";

export type FallbackProxyPool = {
  readonly pick: () => Promise<ParsedProxy | undefined>;
  readonly markFailed: (proxy: ParsedProxy) => void;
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

  return {
    async pick() {
      const pool = await load();
      if (pool.length === 0) {
        return undefined;
      }
      const now = Date.now();
      for (let step = 0; step < pool.length; step += 1) {
        cursor = (cursor + 1) % pool.length;
        const candidate = pool[cursor];
        if (!candidate) continue;
        const until = downUntil.get(candidate.hostPort) ?? 0;
        if (until <= now) {
          return candidate;
        }
      }
      return pool[0];
    },

    markFailed(proxy) {
      downUntil.set(proxy.hostPort, Date.now() + cooldownMs);
    },
  };
}