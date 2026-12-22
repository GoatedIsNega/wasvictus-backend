export type BinInfo = {
  readonly brand: string;
  readonly type: string;
  readonly level: string;
  readonly bank: string;
  readonly country: string;
  readonly flag: string;
};

export type BinLookup = {
  readonly find: (bin: string) => Promise<BinInfo | undefined>;
};

const endpoint = "https://bins.antipublic.cc/bins/";
const timeoutMs = 8000;
const defaultTtlMs = 86_400_000;

type CachedEntry = {
  readonly info: BinInfo | undefined;
  readonly expiresAt: number;
};

function text(payload: Record<string, unknown>, keys: readonly string[]): string {
  for (const key of keys) {
    const value = payload[key];
    if (typeof value === "string" && value.trim()) {
      return value.trim();
    }
  }
  return "";
}

export function createBinLookup(fetchImpl: typeof fetch, ttlMs = defaultTtlMs): BinLookup {
  const cache = new Map<string, CachedEntry>();
  const inflight = new Map<string, Promise<BinInfo | undefined>>();

  const fetchInfo = async (bin: string): Promise<BinInfo | undefined> => {
    try {
      const response = await fetchImpl(`${endpoint}${bin}`, {
        headers: { accept: "application/json" },
        signal: AbortSignal.timeout(timeoutMs),
      });
      if (response.status !== 200) {
        return undefined;
      }
      const payload = (await response.json()) as unknown;
      if (typeof payload !== "object" || payload === null) {
        return undefined;
      }
      const record = payload as Record<string, unknown>;
      const country = text(record, ["country_name", "country"]);
      if (!country) {
        return undefined;
      }
      return {
        brand: text(record, ["brand"]) || "N/A",
        type: text(record, ["type"]) || "N/A",
        level: text(record, ["level"]) || "N/A",
        bank: text(record, ["bank"]) || "N/A",
        country,
        flag: text(record, ["country_flag", "emoji"]),
      };
    } catch {
      return undefined;
    }
  };

  return {
    async find(bin) {
      const digits = bin.replace(/\D/g, "").slice(0, 6);
      if (digits.length < 6) {
        return undefined;
      }
      const cached = cache.get(digits);
      if (cached && cached.expiresAt > Date.now()) {
        return cached.info;
      }
      const pending = inflight.get(digits);
      if (pending) {
        return pending;
      }
      const task = fetchInfo(digits).then((info) => {
        if (info) {
          cache.set(digits, { info, expiresAt: Date.now() + ttlMs });
        }
        inflight.delete(digits);
        return info;
      });
      inflight.set(digits, task);
      return task;
    },
  };
}
