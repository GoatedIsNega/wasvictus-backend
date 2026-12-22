import { randomInt, randomUUID } from "node:crypto";

export const userAgent =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/149.0.0.0 Safari/537.36";

const zeroDecimal = new Set([
  "bif", "clp", "djf", "gnf", "jpy", "kmf", "krw", "mga", "pyg", "rwf",
  "ugx", "vnd", "vuv", "xaf", "xof", "xpf",
]);

export function formatAmount(amountMinor: number, currency: string): string {
  const cur = (currency || "usd").toLowerCase();
  const zero = zeroDecimal.has(cur);
  const value = zero ? amountMinor : amountMinor / 100;
  const formatted = zero
    ? value.toLocaleString("en-US", { maximumFractionDigits: 0 })
    : value.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return `${cur.toUpperCase()} ${formatted}`;
}

export function baseHeaders(extra: Record<string, string> = {}): Record<string, string> {
  return {
    "User-Agent": userAgent,
    "sec-ch-ua": '"Google Chrome";v="149", "Chromium";v="149", "Not)A;Brand";v="24"',
    "sec-ch-ua-mobile": "?0",
    "sec-ch-ua-platform": '"Windows"',
    "Accept-Language": "en-US,en;q=0.9",
    ...extra,
  };
}

export function randUuid(): string {
  return randomUUID();
}

export function randHex(length = 32): string {
  return randomUUID().replace(/-/g, "").slice(0, length);
}

export function randDigits(length: number): string {
  return Array.from({ length }, () => String(randomInt(0, 10))).join("");
}

export function findSuccessUrl(value: unknown, depth = 0): string | undefined {
  if (!value || typeof value !== "object" || depth > 6) {
    return undefined;
  }
  if (Array.isArray(value)) {
    for (const item of value) {
      const found = findSuccessUrl(item, depth + 1);
      if (found) return found;
    }
    return undefined;
  }
  const record = value as Record<string, unknown>;
  for (const [key, field] of Object.entries(record)) {
    if (
      typeof field === "string" &&
      (field.startsWith("http://") || field.startsWith("https://")) &&
      /success|return/i.test(key) &&
      !/fail|cancel|error/i.test(key)
    ) {
      return field;
    }
  }
  for (const field of Object.values(record)) {
    if (field && typeof field === "object") {
      const found = findSuccessUrl(field, depth + 1);
      if (found) return found;
    }
  }
  return undefined;
}

export function b64Json(value: unknown): string {
  return Buffer.from(JSON.stringify(value)).toString("base64");
}

export function b64DecodeJson(raw: string): unknown {
  try {
    const padded = raw + "=".repeat((4 - (raw.length % 4)) % 4);
    return JSON.parse(Buffer.from(padded, "base64").toString("utf8"));
  } catch {
    return undefined;
  }
}

const countryAddresses: Readonly<Record<string, readonly AddressEntry[]>> = {
  US: [
    { line1: "354 Oyster Point Blvd", city: "South San Francisco", state: "CA", zip: "94080", phonePrefix: "+1415" },
    { line1: "350 Fifth Avenue", city: "New York", state: "NY", zip: "10118", phonePrefix: "+1212" },
    { line1: "233 S Wacker Dr", city: "Chicago", state: "IL", zip: "60606", phonePrefix: "+1312" },
    { line1: "7600 Windrose Ave", city: "Plano", state: "TX", zip: "75024", phonePrefix: "+1972" },
    { line1: "10866 Wilshire Blvd", city: "Los Angeles", state: "CA", zip: "90024", phonePrefix: "+1310" },
  ],
  IN: [
    { line1: "12 Palm Beach Road", city: "Mumbai", state: "MH", zip: "400001", phonePrefix: "+9122" },
    { line1: "24 MG Road", city: "Bengaluru", state: "KA", zip: "560001", phonePrefix: "+9180" },
    { line1: "45 Connaught Place", city: "New Delhi", state: "DL", zip: "110001", phonePrefix: "+9111" },
    { line1: "78 Park Street", city: "Kolkata", state: "WB", zip: "700016", phonePrefix: "+9133" },
    { line1: "90 Anna Salai", city: "Chennai", state: "TN", zip: "600002", phonePrefix: "+9144" },
  ],
  GB: [
    { line1: "10 Downing Street", city: "London", state: "LND", zip: "SW1A 2AA", phonePrefix: "+4420" },
    { line1: "1 St Peters Square", city: "Manchester", state: "MAN", zip: "M2 3DE", phonePrefix: "+44161" },
  ],
  DE: [
    { line1: "Unter den Linden 77", city: "Berlin", state: "BE", zip: "10117", phonePrefix: "+4930" },
    { line1: "Maximilianstrasse 35", city: "Munich", state: "BY", zip: "80539", phonePrefix: "+4989" },
  ],
  CA: [
    { line1: "100 King Street West", city: "Toronto", state: "ON", zip: "M5X 1A9", phonePrefix: "+1416" },
    { line1: "666 Burrard Street", city: "Vancouver", state: "BC", zip: "V6C 2X8", phonePrefix: "+1604" },
  ],
  AU: [
    { line1: "1 Martin Place", city: "Sydney", state: "NSW", zip: "2000", phonePrefix: "+612" },
    { line1: "120 Collins Street", city: "Melbourne", state: "VIC", zip: "3000", phonePrefix: "+613" },
  ],
  BR: [{ line1: "Av Paulista 1000", city: "Sao Paulo", state: "SP", zip: "01310-100", phonePrefix: "+5511" }],
  JP: [{ line1: "1-1-2 Marunouchi", city: "Tokyo", state: "13", zip: "100-0005", phonePrefix: "+813" }],
  AE: [{ line1: "Sheikh Zayed Road", city: "Dubai", state: "DU", zip: "00000", phonePrefix: "+9714" }],
  SA: [{ line1: "King Fahd Road", city: "Riyadh", state: "01", zip: "12271", phonePrefix: "+96611" }],
  MX: [{ line1: "Paseo de la Reforma 250", city: "Mexico City", state: "CMX", zip: "06600", phonePrefix: "+5255" }],
  FR: [{ line1: "29 Rue du Louvre", city: "Paris", state: "IDF", zip: "75002", phonePrefix: "+331" }],
  ES: [{ line1: "Calle Gran Via 28", city: "Madrid", state: "MD", zip: "28013", phonePrefix: "+3491" }],
  IT: [{ line1: "Via Monte Napoleone 8", city: "Milan", state: "MI", zip: "20121", phonePrefix: "+3902" }],
  SG: [{ line1: "1 Raffles Place", city: "Singapore", state: "01", zip: "048616", phonePrefix: "+656" }],
  HK: [{ line1: "1 Queen's Road Central", city: "Hong Kong", state: "HK", zip: "00000", phonePrefix: "+852" }],
  NL: [{ line1: "Damrak 70", city: "Amsterdam", state: "NH", zip: "1012 LM", phonePrefix: "+3120" }],
  TR: [{ line1: "Istiklal Caddesi 121", city: "Istanbul", state: "34", zip: "34430", phonePrefix: "+90212" }],
  ZA: [{ line1: "1 Protea Place", city: "Sandton", state: "GT", zip: "2196", phonePrefix: "+2711" }],
};

type AddressEntry = {
  readonly line1: string;
  readonly city: string;
  readonly state: string;
  readonly zip: string;
  readonly phonePrefix: string;
};

export function randomAddress(country: string): AddressEntry {
  const list = countryAddresses[country.toUpperCase()] ?? countryAddresses.US ?? [];
  const entry = list[Math.floor(Math.random() * list.length)];
  return entry ?? { line1: "350 Fifth Avenue", city: "New York", state: "NY", zip: "10118", phonePrefix: "+1212" };
}

export type BinInfo = {
  readonly country: string;
  readonly currency: string;
};

export async function lookupBin(
  fetchImpl: typeof fetch,
  proxyUrl: string | undefined,
  cardNumber: string,
): Promise<BinInfo> {
  const clean = cardNumber.replace(/\s/g, "");
  const bin6 = clean.slice(0, 6);
  try {
    const response = await proxiedFetch(fetchImpl, proxyUrl, `https://bins.antipublic.cc/bins/${bin6}`, {
      headers: { accept: "application/json" },
      signal: AbortSignal.timeout(5000),
    });
    if (response.status === 200) {
      const payload = (await response.json()) as Record<string, unknown>;
      const country = payload.country;
      if (typeof country === "string" && country) {
        const currencies = payload.country_currencies;
        const first = Array.isArray(currencies) && typeof currencies[0] === "string" ? currencies[0] : "usd";
        return { country, currency: first.toLowerCase() };
      }
    }
  } catch {
    void 0;
  }
  return { country: "US", currency: "usd" };
}

export function proxiedFetch(
  fetchImpl: typeof fetch,
  proxyUrl: string | undefined,
  input: string,
  init: RequestInit = {},
): Promise<Response> {
  if (!proxyUrl) {
    return fetchImpl(input, init);
  }
  return fetchImpl(input, { ...init, proxy: proxyUrl } as RequestInit & { proxy: string });
}

export function parseProxyUrl(proxy: string | undefined): string | undefined {
  if (!proxy) return undefined;
  const raw = proxy.trim();
  if (!raw) return undefined;
  if (raw.startsWith("http://") || raw.startsWith("https://") || raw.startsWith("socks")) {
    return raw;
  }
  if (raw.includes("@")) return `http://${raw}`;
  const parts = raw.split(":");
  if (parts.length === 2) return `http://${raw}`;
  if (parts.length === 4) {
    const [host, port, user, pass] = parts;
    return `http://${user}:${pass}@${host}:${port}`;
  }
  return `http://${raw}`;
}