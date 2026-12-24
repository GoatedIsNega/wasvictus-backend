import { parseCookies, type CookieJar } from "@/integrations/checkouters/cookies";

type Json = Record<string, unknown>;

function asRecord(value: unknown): Json {
  return value && typeof value === "object" && !Array.isArray(value) ? (value as Json) : {};
}

function asString(value: unknown): string {
  return typeof value === "string" ? value : "";
}

const SWIGGY_ORIGIN = "https://www.swiggy.com";
const SWIGGY_UA =
  "Mozilla/5.0 (Linux; Android 16; Pixel 10) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/159.0.0.0 Mobile Safari/537.36";

export type SwiggySession = {
  readonly cookie: string;
  readonly mobile: string;
  readonly csrf: string;
  readonly deviceId: string;
};

export type SwiggyRequestResult = {
  readonly status: number;
  readonly body: string;
  readonly headers: Headers;
  readonly url: string;
};

export type SwiggySessionState = {
  readonly cookie: string;
  readonly csrf: string;
};

function mergeCookies(jar: CookieJar, headers: Headers): void {
  const values = headers.getSetCookie ? headers.getSetCookie() : [];
  for (const value of values) {
    const pair = value.split(";")[0]?.trim();
    if (!pair) continue;
    const eq = pair.indexOf("=");
    if (eq <= 0) continue;
    const name = pair.slice(0, eq);
    const cookieValue = pair.slice(eq + 1);
    if (!cookieValue || cookieValue === "deleted") {
      jar.delete(name);
      continue;
    }
    jar.set(name, cookieValue);
  }
}

function cookieHeader(jar: CookieJar): string {
  return [...jar.entries()].map(([name, value]) => `${name}=${value}`).join("; ");
}

function baseHeaders(extra: Record<string, string> = {}): Record<string, string> {
  return {
    accept: "*/*",
    "accept-language": "en-US,en;q=0.9",
    "cache-control": "no-cache",
    pragma: "no-cache",
    origin: SWIGGY_ORIGIN,
    priority: "u=1, i",
    "sec-ch-ua": '"Google Chrome";v="159", "Not/A)Brand";v="8", "Chromium";v="159"',
    "sec-ch-ua-mobile": "?1",
    "sec-ch-ua-platform": '"Android"',
    "sec-fetch-dest": "empty",
    "sec-fetch-mode": "cors",
    "sec-fetch-site": "same-origin",
    "user-agent": SWIGGY_UA,
    "user-id": "0",
    ...extra,
  };
}

function documentHeaders(extra: Record<string, string> = {}): Record<string, string> {
  return {
    accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
    "accept-language": "en-US,en;q=0.9",
    "cache-control": "no-cache",
    pragma: "no-cache",
    "sec-ch-ua": '"Google Chrome";v="159", "Not/A)Brand";v="8", "Chromium";v="159"',
    "sec-ch-ua-mobile": "?1",
    "sec-ch-ua-platform": '"Android"',
    "sec-fetch-dest": "document",
    "sec-fetch-mode": "navigate",
    "sec-fetch-site": "none",
    "upgrade-insecure-requests": "1",
    "user-agent": SWIGGY_UA,
    ...extra,
  };
}

function extractCsrf(html: string): string {
  const match = /csrfToken\s*=\s*"([^"]+)"/.exec(html);
  return match?.[1] ?? "";
}

function isWafChallenge(response: SwiggyRequestResult): boolean {
  return response.status === 202 || response.headers.get("x-amzn-waf-action") === "challenge";
}

export class SwiggyClient {
  private readonly jar: CookieJar = new Map();

  constructor(private readonly proxyUrl: string | undefined) {}

  private async rawFetch(url: string, init: RequestInit = {}): Promise<SwiggyRequestResult> {
    if (!this.proxyUrl) {
      const response = await fetch(url, init);
      return { status: response.status, body: await response.text(), headers: response.headers, url: response.url };
    }
    const { Impit } = await import("impit");
    const client = new Impit({ browser: "chrome151", timeout: 25000, ignoreTlsErrors: true, proxyUrl: this.proxyUrl });
    const response = await client.fetch(url, {
      method: (init.method ?? "GET") as "GET" | "POST",
      headers: new Headers(init.headers),
      body: init.body as string | undefined,
      redirect: "manual",
    });
    return { status: response.status, body: await response.text(), headers: response.headers, url: url };
  }

  private async request(url: string, init: RequestInit = {}): Promise<SwiggyRequestResult> {
    const headers = new Headers(init.headers);
    const cookie = cookieHeader(this.jar);
    if (cookie) headers.set("cookie", cookie);
    const result = await this.rawFetch(url, { ...init, headers });
    mergeCookies(this.jar, result.headers);
    return result;
  }

  async fetchAuthPage(): Promise<{ csrf: string; html: string }> {
    const response = await this.request(`${SWIGGY_ORIGIN}/auth`, {
      method: "GET",
      headers: documentHeaders(),
    });
    const html = response.body;
    const csrf = extractCsrf(html);
    return { csrf, html };
  }

  async requestOtp(mobile: string): Promise<{ ok: boolean; message: string; csrf: string }> {
    const { csrf } = await this.fetchAuthPage();
    if (!csrf) {
      return { ok: false, message: "Could not obtain Swiggy CSRF token (auth page blocked).", csrf: "" };
    }
    const response = await this.request(`${SWIGGY_ORIGIN}/mapi/auth/sms-otp`, {
      method: "POST",
      headers: baseHeaders({
        __fetch_req__: "true",
        "content-type": "application/json",
        platform: "mweb",
        referer: `${SWIGGY_ORIGIN}/auth`,
      }),
      body: JSON.stringify({ mobile, _csrf: csrf }),
    });
    if (isWafChallenge(response)) {
      return {
        ok: false,
        message: "Swiggy WAF challenge required. Try a residential proxy (datacenter IPs are blocked).",
        csrf,
      };
    }
    if (response.status >= 400) {
      return { ok: false, message: `OTP request failed (HTTP ${response.status})`, csrf };
    }
    let payload: Json = {};
    try {
      payload = asRecord(JSON.parse(response.body));
    } catch {
      // Some responses are empty on success.
    }
    const statusCode = payload.statusCode;
    const statusMessage = asString(payload.statusMessage);
    if (typeof statusCode === "number" && statusCode !== 0) {
      return { ok: false, message: statusMessage || "OTP request rejected", csrf };
    }
    return { ok: true, message: statusMessage || "OTP sent", csrf };
  }

  async verifyOtp(otp: string, csrf: string): Promise<{
    ok: boolean;
    message: string;
    session?: SwiggySession;
  }> {
    const response = await this.request(`${SWIGGY_ORIGIN}/mapi/auth/otp-verify`, {
      method: "POST",
      headers: baseHeaders({
        __fetch_req__: "true",
        "content-type": "application/json",
        platform: "mweb",
        referer: `${SWIGGY_ORIGIN}/auth/otp-verify`,
      }),
      body: JSON.stringify({ otp, _csrf: csrf }),
    });
    if (isWafChallenge(response)) {
      return { ok: false, message: "Swiggy WAF challenge required on OTP verify. Try a residential proxy." };
    }
    let payload: Json;
    try {
      payload = asRecord(JSON.parse(response.body));
    } catch {
      return { ok: false, message: `Invalid OTP response (HTTP ${response.status})` };
    }
    const statusCode = payload.statusCode;
    const statusMessage = asString(payload.statusMessage);
    if (typeof statusCode === "number" && statusCode !== 0) {
      return { ok: false, message: statusMessage || "OTP verification failed" };
    }
    const data = asRecord(payload.data);
    const token = asString(data.token);
    const mobile = asString(data.mobile);
    const deviceId = this.jar.get("_device_id") ?? "";
    if (!token || !mobile) {
      return { ok: false, message: statusMessage || "OTP verified but no token returned" };
    }
    return {
      ok: true,
      message: "Login successful",
      session: {
        cookie: cookieHeader(this.jar),
        mobile,
        csrf,
        deviceId,
      },
    };
  }

  getCookie(): string {
    return cookieHeader(this.jar);
  }
}

// ---- Cookie login (mirrors the Myntra saved-cookie flow) ----

// Cookies the Swiggy checkouter actually needs. Anything else the browser sends is dropped.
const REQUIRED_COOKIES: readonly string[] = [
  "_is_logged_in",
  "_cid",
  "_device_id",
  "_swuid",
  "_sid",
  "_session_tid",
  "tid",
  "token",
  "userLocation",
  "deliveryAddressId",
  "dadl",
];

export type TrimmedSwiggyCookie = {
  readonly cookie: string;
  readonly keys: readonly string[];
  readonly missing: readonly string[];
};

export function trimSwiggyCookie(raw: string): TrimmedSwiggyCookie {
  const jar: CookieJar = parseCookies(raw);
  const kept: string[] = [];
  for (const key of REQUIRED_COOKIES) {
    const value = jar.get(key);
    if (value !== undefined && value !== "") {
      kept.push(`${key}=${value}`);
    }
  }
  const present = new Set(kept.map((entry) => entry.slice(0, entry.indexOf("="))));
  const missing = REQUIRED_COOKIES.filter((key) => !present.has(key));
  return { cookie: kept.join("; "), keys: [...present], missing };
}

export function hasMinimumSwiggyCookie(raw: string): boolean {
  const trimmed = trimSwiggyCookie(raw);
  const loggedIn = trimmed.keys.includes("_is_logged_in");
  const auth = trimmed.keys.includes("tid") || trimmed.keys.includes("token") || trimmed.keys.includes("_cid");
  return loggedIn && auth;
}

export type SwiggyVerifyResult = {
  readonly ok: boolean;
  readonly message: string;
  readonly restaurantReady: boolean;
};

type GeoPoint = { readonly lat: string; readonly lng: string };

const fallbackGeo: GeoPoint = { lat: "27.3849625", lng: "79.6132656" };

type JwtClaims = { readonly exp?: number };

function decodeJwtClaims(token: string): JwtClaims | undefined {
  const parts = token.split(".");
  if (parts.length < 2 || !parts[1]) return undefined;
  try {
    const decoded = JSON.parse(Buffer.from(parts[1], "base64").toString("utf8")) as JwtClaims;
    return decoded;
  } catch {
    return undefined;
  }
}

function tidExpired(jar: CookieJar): boolean {
  const tid = jar.get("tid") ?? "";
  if (!tid) return false;
  const claims = decodeJwtClaims(tid);
  if (!claims || typeof claims.exp !== "number") return false;
  return claims.exp * 1000 <= Date.now();
}

function parseGeo(jar: CookieJar): GeoPoint {
  const raw = jar.get("userLocation") ?? "";
  if (!raw) return fallbackGeo;
  try {
    const record = asRecord(JSON.parse(decodeURIComponent(raw)));
    const lat = asString(record.lat) || fallbackGeo.lat;
    const lng = asString(record.lng) || fallbackGeo.lng;
    return { lat, lng };
  } catch {
    return fallbackGeo;
  }
}

function swiggyCookieHeaders(cookie: string, extra: Record<string, string> = {}): Record<string, string> {
  const jar: CookieJar = new Map();
  for (const part of cookie.split(/;\s*/)) {
    const index = part.indexOf("=");
    if (index > 0) jar.set(part.slice(0, index).trim(), part.slice(index + 1).trim());
  }
  const deviceId = jar.get("_device_id") ?? jar.get("_swuid") ?? "";
  const tid = jar.get("tid") ?? "";
  const token = jar.get("token") ?? "";
  const sid = jar.get("_sid") ?? "";
  const userId = (() => {
    const cid = jar.get("_cid") ?? "";
    if (!cid) return "";
    try {
      return Buffer.from(cid, "base64").toString("utf8");
    } catch {
      return "";
    }
  })();
  return {
    accept: "application/json, text/plain, */*",
    "accept-language": "en-US,en;q=0.9",
    "cache-control": "no-cache",
    pragma: "no-cache",
    "user-agent": SWIGGY_UA,
    cookie,
    ...(deviceId ? { deviceid: deviceId, swuid: deviceId, "x-device-id": deviceId } : {}),
    ...(tid ? { tid } : {}),
    ...(token ? { token } : {}),
    ...(sid ? { sid } : {}),
    ...(userId ? { userid: userId } : {}),
    ...extra,
  };
}

export class SwiggyCookieSession {
  private readonly jar: CookieJar = new Map();

  constructor(private readonly cookie: string) {
    for (const part of cookie.split(/;\s*/)) {
      const index = part.indexOf("=");
      if (index > 0) this.jar.set(part.slice(0, index).trim(), part.slice(index + 1).trim());
    }
  }

  geo(): GeoPoint {
    return parseGeo(this.jar);
  }

  cookies(): CookieJar {
    return this.jar;
  }

  async requestJson(url: string, init: RequestInit = {}): Promise<{ status: number; json: Json; text: string }> {
    const response = await fetch(url, {
      ...init,
      headers: {
        ...swiggyCookieHeaders(this.cookie),
        ...((init.headers as Record<string, string> | undefined) ?? {}),
      },
    });
    const text = await response.text();
    let json: Json = {};
    try {
      json = asRecord(JSON.parse(text));
    } catch {
      json = {};
    }
    return { status: response.status, json, text };
  }
}

export async function verifySwiggyCookie(cookie: string): Promise<SwiggyVerifyResult> {
  const trimmed = trimSwiggyCookie(cookie);
  if (!hasMinimumSwiggyCookie(trimmed.cookie)) {
    return {
      ok: false,
      message: "Cookie is missing Swiggy login cookies (_is_logged_in + tid/token). Copy the full Cookie header while logged in.",
      restaurantReady: false,
    };
  }
  const session = new SwiggyCookieSession(trimmed.cookie);
  if (tidExpired(session.cookies())) {
    return {
      ok: false,
      message: "Swiggy session expired (tid). Copy a fresh Cookie header after logging in again.",
      restaurantReady: false,
    };
  }
  return { ok: true, message: "Swiggy session is valid.", restaurantReady: true };
}

// ---- Restaurant + menu resolution ----

export type SwiggyMenuItem = {
  readonly id: string;
  readonly name: string;
  readonly price: number;
  readonly inStock: boolean;
  readonly category: string;
  readonly isVeg: boolean;
};

export type SwiggyRestaurant = {
  readonly id: string;
  readonly name: string;
  readonly city: string;
  readonly items: readonly SwiggyMenuItem[];
};

export function parseRestaurantId(url: string): string {
  const match = /rest(\d+)/i.exec(url);
  if (match?.[1]) return match[1];
  const numeric = /\/restaurant\/[^/]*?(\d{5,})/.exec(url);
  if (numeric?.[1]) return numeric[1];
  throw new Error("Invalid Swiggy restaurant URL. Expected a /restaurant/<slug>-rest<id> link.");
}

function collectDishItems(node: unknown, out: SwiggyMenuItem[]): void {
  if (!node || typeof node !== "object") return;
  if (Array.isArray(node)) {
    for (const entry of node) collectDishItems(entry, out);
    return;
  }
  const record = node as Record<string, unknown>;
  const info = record.info;
  if (info && typeof info === "object" && !Array.isArray(info)) {
    const fields = info as Record<string, unknown>;
    const type = asString(record["@type"]);
    if (type.includes("Dish") || type.includes("item.v2.Dish")) {
      const id = asString(fields.id);
      const name = asString(fields.name);
      const price = typeof fields.price === "number" ? fields.price : Number(asString(fields.price));
      if (id && name) {
        out.push({
          id,
          name,
          price: Number.isFinite(price) ? price : 0,
          inStock: fields.inStock !== 0,
          category: asString(fields.category),
          isVeg: fields.isVeg === 1 || fields.itemAttribute?.toString().includes("VEG") === true,
        });
      }
    }
  }
  for (const value of Object.values(record)) {
    if (value && typeof value === "object") collectDishItems(value, out);
  }
}

export async function fetchSwiggyMenu(
  cookie: string,
  restaurantId: string,
  geo?: GeoPoint,
): Promise<SwiggyRestaurant> {
  const session = new SwiggyCookieSession(cookie);
  const point = geo ?? session.geo();
  const response = await fetch(
    `${SWIGGY_ORIGIN}/mapi/menu/pl?page-type=REGULAR_MENU&complete-menu=true&lat=${point.lat}&lng=${point.lng}&restaurantId=${restaurantId}`,
    {
      headers: {
        accept: "application/json",
        "accept-language": "en-US,en;q=0.9",
        "user-agent": SWIGGY_UA,
        referer: `${SWIGGY_ORIGIN}/`,
      },
    },
  );
  const text = await response.text();
  let json: Json = {};
  try {
    json = asRecord(JSON.parse(text));
  } catch {
    json = {};
  }
  const result = { status: response.status, json, text };
  if (result.status === 202) {
    throw new Error("Swiggy WAF challenge blocked this IP. Try a residential proxy.");
  }
  if (result.status !== 200 || result.json.statusCode !== 0) {
    throw new Error(`Swiggy menu unavailable (HTTP ${result.status})`);
  }
  const data = asRecord(result.json.data);
  const cards = Array.isArray(data.cards) ? (data.cards as unknown[]) : [];
  let restaurantName = "";
  let restaurantCity = "";
  const items: SwiggyMenuItem[] = [];
  for (const card of cards) {
    const outer = asRecord(card);
    const inner = asRecord(outer.card);
    const body = asRecord(inner.card);
    const info = asRecord(body.info);
    if (asString(info.name) && asString(info.id) === restaurantId) {
      restaurantName = asString(info.name);
      restaurantCity = asString(info.city);
    }
    collectDishItems(card, items);
  }
  if (items.length === 0) {
    throw new Error("Swiggy menu had no items.");
  }
  return { id: restaurantId, name: restaurantName, city: restaurantCity, items };
}