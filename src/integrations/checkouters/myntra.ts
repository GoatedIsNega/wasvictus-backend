import { proxiedFetch, userAgent } from "@/integrations/checkouters/common";
import type { RawOutcome } from "@/models/checkouter";

const MYNTRA_ORIGIN = "https://www.myntra.com";
const PPS_ORIGIN = "https://pps.myntra.com";
const PPS_INSTRUMENTS_PATH = "/payment-instruments/v1/instruments/at";
const PPS_PAYNOW_PATH = "/myntra-payment-plan-service/v3/paynow";

const ABTEST =
  "config.bucket=regular;pdp.desktop.savedAddress=enabled;coupon.cart.channelAware=channelAware_Enabled;returns.obd=enabled;appsFlyerSmartBanner=enabled;non.wpr.flow=Test;plp.rnw=enabled;tagloop.adoption.ab=Test;exchange.wpr.flow.5=Test;rnr.brand_incentivization=enabled;coupon.strikeoff.isp=manualapplyenabled;pdp.v3=enabled;checkout.cartmerge=enabled;cart.mongoMigration=disabled;";

type JsonRecord = Record<string, unknown>;

function asRecord(value: unknown): JsonRecord {
  return value && typeof value === "object" && !Array.isArray(value) ? (value as JsonRecord) : {};
}

type CookieJar = Map<string, string>;

function parseCookiePairInto(jar: CookieJar, part: string): void {
  let segment = part.trim();
  if (!segment) return;
  if (segment.toLowerCase().startsWith("cookie:")) {
    segment = segment.slice(segment.indexOf(":") + 1).trim();
  }
  // "name<TAB>value" (tab-separated cookie-editor export)
  if (segment.includes("\t") && !segment.includes("=")) {
    const [name, ...rest] = segment.split("\t");
    const value = rest.join("\t").trim();
    if (name?.trim() && value) jar.set(name.trim(), value);
    return;
  }
  const index = segment.indexOf("=");
  if (index <= 0) return;
  const name = segment.slice(0, index).trim();
  const value = segment.slice(index + 1).trim();
  if (name && !name.includes(" ") && !name.includes("\t")) {
    jar.set(name, value);
  }
}

function parseCookieJson(jar: CookieJar, raw: string): boolean {
  const trimmed = raw.trim();
  if (!trimmed.startsWith("[") && !trimmed.startsWith("{")) return false;
  try {
    const data = JSON.parse(trimmed) as unknown;
    if (Array.isArray(data)) {
      for (const entry of data) {
        if (entry && typeof entry === "object") {
          const record = entry as Record<string, unknown>;
          const name = record.name ?? record.key;
          const value = record.value;
          if (typeof name === "string" && name && (typeof value === "string" || typeof value === "number")) {
            jar.set(name, String(value));
          }
        }
      }
      return jar.size > 0;
    }
    if (data && typeof data === "object") {
      for (const [name, value] of Object.entries(data as Record<string, unknown>)) {
        if (typeof value === "string" || typeof value === "number") {
          jar.set(name, String(value));
        }
      }
      return jar.size > 0;
    }
  } catch {
    // fall through to the tolerant scan below (handles Telegram-truncated JSON)
  }
  // Tolerant scan: pull "name": "..." / "value": "..." pairs even from invalid/truncated JSON.
  const nameValuePattern =
    /"name"\s*:\s*"((?:[^"\\]|\\.)*)"[\s\S]*?"value"\s*:\s*"((?:[^"\\]|\\.)*)"/g;
  let matched = false;
  for (const match of trimmed.matchAll(nameValuePattern)) {
    const name = JSON.parse(`"${match[1]}"`) as string;
    const value = JSON.parse(`"${match[2]}"`) as string;
    if (name) {
      jar.set(name, value);
      matched = true;
    }
  }
  if (matched) return true;
  // Object form truncated: {"at":"...", "user_uuid":"..."
  const keyValuePattern = /"([A-Za-z0-9_.\-]+)"\s*:\s*"((?:[^"\\]|\\.)*)"/g;
  for (const match of trimmed.matchAll(keyValuePattern)) {
    const name = match[1] ?? "";
    if (name === "name" || name === "value" || !name) continue;
    try {
      const value = JSON.parse(`"${match[2]}"`) as string;
      jar.set(name, value);
      matched = true;
    } catch {
      void 0;
    }
  }
  return matched;
}

function parseCookie(raw: string): CookieJar {
  const jar: CookieJar = new Map();
  if (parseCookieJson(jar, raw)) {
    return jar;
  }
  // Support both ";"-separated and newline-separated (one cookie per line) formats.
  const text = raw.replace(/^["']|["']$/g, "").replace(/\r/g, "");
  const normalized = text.includes(";") ? text : text.replace(/\n+/g, ";");
  const parts = normalized.includes(";") ? normalized.split(/;\s*|\n+/) : normalized.split(/\n+/);
  for (const part of parts) {
    parseCookiePairInto(jar, part);
  }
  return jar;
}

// Cookies the Myntra checkouter actually needs. Anything else the browser sends is dropped.
const REQUIRED_COOKIES: readonly string[] = [
  "user_uuid",
  "uidx",
  "at",
  "rt",
  "user_session",
  "_xsrf",
  "oai",
  "oaui",
  "mynt-ulc",
  "mynt-ulc-api",
  "_d_id",
  "_ma_session",
];

export type TrimmedCookie = {
  readonly cookie: string;
  readonly keys: readonly string[];
  readonly missing: readonly string[];
};

export function trimMyntraCookie(raw: string): TrimmedCookie {
  const jar = parseCookie(raw);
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

export function hasMinimumMyntraCookie(raw: string): boolean {
  const jar = parseCookie(raw);
  const authPresent =
    Boolean(jar.get("at")) ||
    Boolean(jar.get("user_session")) ||
    Boolean(jar.get("user_uuid")) ||
    Boolean(jar.get("uidx"));
  return authPresent && Boolean(jar.get("_xsrf"));
}

export type MyntraVerifyResult = {
  readonly ok: boolean;
  readonly message: string;
  readonly addressReady: boolean;
};

export async function verifyMyntraCookie(
  cookie: string,
  proxyUrl: string | undefined,
  fetchImpl: typeof fetch,
): Promise<MyntraVerifyResult> {
  const session = new MyntraSession(cookie, fetchImpl, proxyUrl);
  try {
    const cart = await session.myntraJson(`${MYNTRA_ORIGIN}/gateway/v1/cart/default`, {
      method: "GET",
    });
    if (cart.status !== 200) {
      return {
        ok: false,
        message: "Myntra rejected this session (not logged in or cookie expired).",
        addressReady: false,
      };
    }
    const authenticated =
      Boolean(String(cart.json.createdBy ?? "")) || Boolean(cartIdOf(cart.json));
    if (!authenticated) {
      return {
        ok: false,
        message: "Myntra session is not logged in.",
        addressReady: false,
      };
    }
    const addressReady = resolveAddress(session.cookie()) !== undefined;
    return {
      ok: true,
      message: "Myntra session is valid.",
      addressReady,
    };
  } catch (error) {
    const message = error instanceof Error ? error.message : "Myntra verification failed";
    return { ok: false, message, addressReady: false };
  }
}

function cookieHeader(jar: CookieJar): string {
  return [...jar.entries()].map(([key, value]) => `${key}=${value}`).join("; ");
}

function mergeCookies(jar: CookieJar, headers: Headers): void {
  const values = headers.getSetCookie ? headers.getSetCookie() : [];
  const fallback = headers.get("set-cookie");
  const list = values.length > 0 ? values : fallback ? [fallback] : [];
  for (const raw of list) {
    for (const part of raw.split(/,(?=[^;]+?=)/)) {
      const pair = part.split(";")[0]?.trim();
      if (!pair) continue;
      const index = pair.indexOf("=");
      if (index > 0) {
        jar.set(pair.slice(0, index), pair.slice(index + 1));
      }
    }
  }
}

function resolveAddress(jar: CookieJar): { readonly addressId: string; readonly unifiedAddressId: string } | undefined {
  const direct = jar.get("oai") ?? "";
  const unifiedDirect = jar.get("oaui") ?? "";
  if (direct) {
    const unified = unifiedDirect || `${direct}:1`;
    try {
      return { addressId: direct, unifiedAddressId: decodeURIComponent(unified) };
    } catch {
      return { addressId: direct, unifiedAddressId: unified };
    }
  }
  for (const key of ["mynt-ulc", "mynt-ulc-api"]) {
    const raw = jar.get(key) ?? "";
    if (!raw) continue;
    let decoded = raw;
    try {
      decoded = decodeURIComponent(raw);
    } catch {
      decoded = raw;
    }
    const match = decoded.match(/addressId:([0-9]+)/);
    if (match?.[1]) {
      const addressId = match[1];
      return { addressId, unifiedAddressId: `${addressId}:1` };
    }
  }
  return undefined;
}

type LocationContext = {
  readonly pincode: string;
  readonly lat: string;
  readonly long: string;
  readonly hexagonId: string;
  readonly city: string;
  readonly stateCode: string;
};

function parseLocation(jar: CookieJar): LocationContext {
  const fallback: LocationContext = {
    pincode: "783384",
    lat: "26.33765",
    long: "90.66468",
    hexagonId: "8a3ce08e409ffff",
    city: "Abhayapuri",
    stateCode: "AS",
  };
  const raw = jar.get("mynt-ulc") ?? jar.get("mynt-ulc-api") ?? "";
  if (!raw) return fallback;
  let decoded = raw;
  try {
    decoded = decodeURIComponent(raw);
  } catch {
    decoded = raw;
  }
  const fields: Record<string, string> = {};
  for (const segment of decoded.split("|")) {
    const index = segment.indexOf(":");
    if (index > 0) {
      fields[segment.slice(0, index)] = segment.slice(index + 1);
    }
  }
  return {
    pincode: fields.pincode || fallback.pincode,
    lat: fields.lat || fallback.lat,
    long: fields.long || fallback.long,
    hexagonId: fields.hexagonId || fallback.hexagonId,
    city: fields.city || fallback.city,
    stateCode: fields.stateCode || fallback.stateCode,
  };
}

function locationContextHeader(loc: LocationContext): string {
  return `pincode=${loc.pincode};source=USER;lat=${loc.lat};long=${loc.long};hexagonId=${loc.hexagonId};city=${loc.city};stateCode=${loc.stateCode}`;
}

function sessionIdFor(jar: CookieJar, deviceId: string): string {
  const maRaw = jar.get("_ma_session") ?? "";
  let maId = "";
  if (maRaw) {
    try {
      const decoded = decodeURIComponent(maRaw);
      maId = String(asRecord(JSON.parse(decoded)).id ?? "");
    } catch {
      maId = "";
    }
  }
  return maId ? `${maId}-${deviceId}` : deviceId;
}

type ProductTarget = {
  readonly styleId: string;
  readonly skuId: string;
  readonly sellerPartnerId: string;
  readonly xsrf: string;
};

function parseProductUrl(raw: string, jar: CookieJar): ProductTarget {
  const url = new URL(raw);
  const segments = url.pathname.split("/").filter(Boolean);
  let styleId = "";
  for (let index = segments.length - 1; index >= 0; index -= 1) {
    const segment = segments[index] ?? "";
    if (/^\d{5,}$/.test(segment)) {
      styleId = segment;
      break;
    }
  }
  const skuId = url.searchParams.get("skuId") ?? "";
  const sellerPartnerId = url.searchParams.get("sellerPartnerId") ?? "";
  const xsrf = jar.get("_xsrf") ?? "";
  if (!styleId || !skuId || !sellerPartnerId) {
    throw new Error(
      "Invalid Myntra product URL. Expected a product/buy URL containing skuId and sellerPartnerId.",
    );
  }
  return { styleId, skuId, sellerPartnerId, xsrf };
}

class MyntraSession {
  private readonly jar: CookieJar;

  constructor(
    cookie: string,
    private readonly fetchImpl: typeof fetch,
    private readonly proxyUrl: string | undefined,
  ) {
    this.jar = parseCookie(cookie);
  }

  deviceId(): string {
    return (
      this.jar.get("_d_id") ??
      this.jar.get("deviceid") ??
      "f2ee38c8-4db8-4064-a826-33c1df9b3301"
    );
  }

  cookie(): CookieJar {
    return this.jar;
  }

  private xMetaApp(): string {
    const deviceId = this.deviceId();
    const loc = parseLocation(this.jar);
    const sessionId = sessionIdFor(this.jar, deviceId);
    return `deviceID=${deviceId}, sessionID=${sessionId},hexagonId=${loc.hexagonId}`;
  }

  private baseHeaders(endpoint: string): Record<string, string> {
    const loc = parseLocation(this.jar);
    return {
      "User-Agent": userAgent,
      "accept-language": "en-US,en;q=0.9",
      accept: "*/*",
      origin: MYNTRA_ORIGIN,
      referer: `${MYNTRA_ORIGIN}/`,
      cookie: cookieHeader(this.jar),
      "x-requested-with": "browser",
      "x-myntraweb": "Yes",
      deviceid: this.deviceId(),
      "x-myntra-abtest": ABTEST,
      "x-meta-app": "channel=web",
      "x-myntra-client-id": "checkoutui",
      "x-myntra-pps": "juspayUpiRouting=disabled;",
      "x-myntra-public-endpoint": endpoint,
      xmetaapp: this.xMetaApp(),
      "x-location-context": locationContextHeader(loc),
      client: "checkout",
      version: "1.0",
    };
  }

  async request(url: string, init: RequestInit = {}): Promise<Response> {
    const endpoint = `path=${new URL(url).pathname};method=${(init.method ?? "GET").toUpperCase()}`;
    const response = await proxiedFetch(this.fetchImpl, this.proxyUrl, url, {
      ...init,
      redirect: init.redirect ?? "manual",
      headers: {
        ...this.baseHeaders(endpoint),
        ...((init.headers as Record<string, string> | undefined) ?? {}),
      },
      signal: init.signal ?? AbortSignal.timeout(25000),
    });
    mergeCookies(this.jar, response.headers);
    return response;
  }

  async myntraJson(url: string, init: RequestInit = {}): Promise<{ status: number; json: JsonRecord }> {
    const response = await this.request(url, {
      ...init,
      headers: {
        "content-type": "application/json",
        ...((init.headers as Record<string, string> | undefined) ?? {}),
      },
    });
    const json = asRecord(await response.json().catch(() => ({})));
    return { status: response.status, json };
  }

  async ppsJson(
    path: string,
    body: JsonRecord,
    method = "POST",
  ): Promise<{ status: number; json: JsonRecord; text: string }> {
    const url = `${PPS_ORIGIN}${path}`;
    const headers = this.baseHeaders(`path=${path};method=${method}`);
    const response = await proxiedFetch(this.fetchImpl, this.proxyUrl, url, {
      method,
      redirect: "manual",
      headers: {
        ...headers,
        accept: "*/*",
        "cache-control": "no-cache",
        pragma: "no-cache",
        priority: "u=1, i",
        "content-type": "application/json",
        origin: MYNTRA_ORIGIN,
        referer: `${MYNTRA_ORIGIN}/`,
        "sec-ch-ua": '"Google Chrome";v="159", "Not/A)Brand";v="8", "Chromium";v="159"',
        "sec-ch-ua-mobile": "?0",
        "sec-ch-ua-platform": '"Windows"',
        "sec-fetch-dest": "empty",
        "sec-fetch-mode": "cors",
        "sec-fetch-site": "same-site",
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(25000),
    });
    const text = await response.text();
    mergeCookies(this.jar, response.headers);
    let json: JsonRecord = {};
    try {
      json = asRecord(JSON.parse(text));
    } catch {
      json = {};
    }
    return { status: response.status, json, text };
  }
}

type CartProduct = {
  readonly itemId?: number | string;
  readonly skuId?: number | string;
  readonly id?: number | string;
};

function productsOf(cart: JsonRecord): CartProduct[] {
  const raw = cart.products;
  return Array.isArray(raw) ? (raw as CartProduct[]) : [];
}

function cartTotal(cart: JsonRecord): number | undefined {
  const price = asRecord(cart.price);
  const total = price.total;
  if (typeof total === "number" && Number.isFinite(total)) return total;
  if (typeof total === "string" && total.trim() && Number.isFinite(Number(total))) {
    return Number(total);
  }
  return undefined;
}

function cartIdOf(cart: JsonRecord): string {
  return String(cart.id ?? "");
}

type MyntraInput = {
  readonly card: {
    readonly number: string;
    readonly cvv: string;
    readonly month: number;
    readonly year: number;
  };
  readonly productUrl?: string;
  readonly cookie: string;
  readonly proxyUrl?: string;
  readonly fetch: typeof fetch;
};

const successPattern =
  /payment\s+success|payment\s+successful|transaction\s+success|transaction\s+successful|order\s+placed|order\s+confirmed|payment\s+captured|payment\s+approved|payment\s+accepted/i;
const failedPattern =
  /payment\s+failed|transaction\s+failed|payment\s+declined|declined|insufficient|do not honor|do not honour|invalid card|expired\s+card|incorrect\s+cvv|invalid\s+cvv|authentication\s+failed|card\s+not\s+supported|not\s+authorized|not\s+authorised|rejected|blocked\s+user/i;
const otpPattern =
  /otp|one[\s-]?time\s+password|3d\s+secure|3ds|challenge|authenticate|authentication\s+required|verify\s+your\s+card/i;

function classifyText(raw: string): RawOutcome | undefined {
  const normalized = raw.replace(/\s+/g, " ");
  if (successPattern.test(normalized)) {
    return { status: "succeeded", message: "Payment successful" };
  }
  if (failedPattern.test(normalized)) {
    return { status: "failed", message: "Payment declined" };
  }
  if (otpPattern.test(normalized)) {
    return { status: "requires_action", message: "3DS / OTP required by bank" };
  }
  return undefined;
}

function twoDigitYear(year: number): string {
  const text = String(year);
  return text.length === 4 ? text.slice(2) : text;
}

function classifyJuspayOutcome(status: number, text: string, json: JsonRecord): RawOutcome {
  const statusField = String(json.status ?? json.txnStatus ?? json.txn_status ?? json.result ?? "").toLowerCase();
  const message = String(json.message ?? json.errorMessage ?? json.userMessage ?? json.error ?? "").trim();

  if (statusField) {
    if (statusField.includes("succeed") || statusField.includes("success") || statusField.includes("captured") || statusField.includes("charged") || statusField.includes("paid")) {
      return { status: "succeeded", message: message || "Payment successful" };
    }
    if (statusField.includes("authori")) {
      return { status: "requires_action", message: message || "Authorized, awaiting confirmation" };
    }
    if (statusField.includes("fail") || statusField.includes("declined") || statusField.includes("error") || statusField.includes("rejected")) {
      return { status: "failed", message: message || "Payment declined" };
    }
    if (statusField.includes("pending") || statusField.includes("processing") || statusField.includes("otp")) {
      return { status: "requires_action", message: message || "3DS / OTP required by bank" };
    }
  }

  const fromText = classifyText(text);
  if (fromText) return fromText;

  if (status >= 400) {
    return { status: "failed", message: message || `Payment declined (HTTP ${status})` };
  }
  return { status: "requires_action", message: message || "Payment submitted, 3DS / OTP required" };
}

async function followJuspay(
  fetchImpl: typeof fetch,
  postURL: string,
  referer: string,
): Promise<RawOutcome> {
  try {
    const response = await fetchImpl(postURL, {
      redirect: "manual",
      headers: {
        "User-Agent": userAgent,
        accept: "text/html,application/json,*/*",
        "accept-language": "en-US,en;q=0.9",
        "sec-fetch-dest": "document",
        "sec-fetch-mode": "navigate",
        "sec-fetch-site": "cross-site",
        referer,
      },
      signal: AbortSignal.timeout(20000),
    });
    const location = response.headers.get("location") ?? "";
    const text = await response.text();
    let json: JsonRecord = {};
    try {
      json = asRecord(JSON.parse(text));
    } catch {
      json = {};
    }
    if (Object.keys(json).length > 0) {
      return classifyJuspayOutcome(response.status, text, json);
    }
    const fromText = classifyText(text);
    if (fromText) return fromText;
    if (location) {
      const fromLocation = classifyText(location);
      if (fromLocation) return fromLocation;
    }
    if (response.status >= 400) {
      return { status: "failed", message: `Payment declined (HTTP ${response.status})` };
    }
    return { status: "requires_action", message: "Payment submitted, 3DS / OTP required" };
  } catch (error) {
    const message = error instanceof Error ? error.message : "Juspay redirect failed";
    return { status: "error", message };
  }
}

export async function myntraCheckout(input: MyntraInput): Promise<RawOutcome> {
  const cookie = input.cookie.trim();
  if (!cookie) {
    return { status: "error", message: "Myntra session not saved. Save a session first with the Myntra save command." };
  }
  if (!input.productUrl) {
    return { status: "error", message: "Missing Myntra product URL." };
  }

  const session = new MyntraSession(cookie, input.fetch, input.proxyUrl);
  const jar = session.cookie();
  const deviceId = session.deviceId();

  let target: ProductTarget;
  try {
    target = parseProductUrl(input.productUrl, jar);
  } catch (error) {
    return { status: "error", message: error instanceof Error ? error.message : "Invalid product URL" };
  }

  const address = resolveAddress(jar);
  if (!address) {
    return {
      status: "error",
      message: "Myntra session has no saved address. Ensure the account has a default address before saving the session.",
    };
  }

  // 1. Load cart
  const cartResult = await session.myntraJson(`${MYNTRA_ORIGIN}/gateway/v1/cart/default`, {
    method: "GET",
  });
  if (cartResult.status !== 200) {
    return { status: "error", message: `Cart load failed (HTTP ${cartResult.status})` };
  }
  const cartId = cartIdOf(cartResult.json);
  if (!cartId) {
    return { status: "error", message: "Could not resolve Myntra cart id (session may be expired)" };
  }

  // 2. Empty cart
  const existing = productsOf(cartResult.json);
  if (existing.length > 0) {
    const items = existing
      .map((product) => product.itemId)
      .filter((itemId): itemId is number | string => itemId !== undefined)
      .map((itemId) => ({ itemId }));
    if (items.length > 0) {
      await session.myntraJson(
        `${MYNTRA_ORIGIN}/gateway/v1/cart/default/remove?unselected=true`,
        {
          method: "PUT",
          body: JSON.stringify(items),
          headers: { pagesource: "cart" },
        },
      );
    }
  }

  // 3. Add product
  const addResult = await session.myntraJson(`${MYNTRA_ORIGIN}/gateway/v1/cart/default/add`, {
    method: "POST",
    body: JSON.stringify({
      skuId: Number(target.skuId),
      id: Number(target.styleId),
      xsrf: target.xsrf,
      sellerPartnerId: Number(target.sellerPartnerId),
      quantity: 1,
    }),
  });
  if (addResult.status !== 200) {
    return { status: "error", message: `Add to cart failed (HTTP ${addResult.status})` };
  }
  const amount = cartTotal(addResult.json) ?? cartTotal(cartResult.json);
  if (amount === undefined) {
    return { status: "error", message: "Could not resolve cart amount after add" };
  }

  // 4. Select default address
  const addressUrl =
    `${MYNTRA_ORIGIN}/gateway/v1/cart/default/address` +
    `?unifiedAddressId=${address.unifiedAddressId}` +
    `&addressId=${address.addressId}`;
  const addressResult = await session.myntraJson(addressUrl, {
    method: "PUT",
    headers: {
      "content-length": "0",
      pagesource: "address",
      referer: `${MYNTRA_ORIGIN}/checkout/address`,
    },
  });
  if (addressResult.status !== 200) {
    return { status: "error", message: `Address selection failed (HTTP ${addressResult.status})` };
  }

  // 5. Fetch CSRF token for payment
  const userUuid = jar.get("user_uuid") ?? jar.get("uidx") ?? "";
  const xMetaApp = `deviceID=${deviceId}, sessionID=${sessionIdFor(jar, deviceId)},hexagonId=${parseLocation(jar).hexagonId}`;
  const instruments = await session.ppsJson(PPS_INSTRUMENTS_PATH, {
    cartContext: "default",
    cartId,
    clientContext: "responsive",
    profile: "www.myntra.com",
    channel: "desktop",
    xMetaApp,
  });
  if (instruments.status !== 200) {
    return { status: "error", message: `Payment instruments failed (HTTP ${instruments.status})` };
  }
  const csrf = String(instruments.json.csrfToken ?? "");
  if (!csrf) {
    return { status: "error", message: "Could not obtain payment CSRF token (session may be expired)" };
  }

  // 6. Pay now
  const cardNumber = input.card.number.replace(/\D/g, "");
  const paynowBody = {
    cardNumber,
    cardMonth: String(input.card.month).padStart(2, "0"),
    cardYear: twoDigitYear(input.card.year),
    cvvCode: input.card.cvv,
    otherCards: false,
    saveCard: "on",
    useSavedCard: false,
    user: userUuid,
    paymenInstrument: "creditcard",
    bankCashbackEligible: "false",
    bankCashbackAmount: 0,
    tokenizationConsent: "true",
    amount,
    csrf,
    cartContext: "default",
    cartId,
    clientContext: "responsive",
    paymentMethods: "creditcard",
    profile: "www.myntra.com",
    xMetaApp,
    channel: "desktop",
  };

  let payResult: { status: number; json: JsonRecord; text: string } | undefined;
  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      payResult = await session.ppsJson(PPS_PAYNOW_PATH, paynowBody);
      break;
    } catch {
      void 0;
    }
  }
  if (!payResult) {
    return { status: "error", message: "Paynow request failed after retries" };
  }

  if (payResult.status !== 200) {
    const message =
      String(payResult.json.message ?? payResult.json.error ?? "").trim() ||
      `Paynow failed (HTTP ${payResult.status})`;
    return { status: "failed", message };
  }

  const postURL = String(payResult.json.postURL ?? "");
  if (!postURL) {
    // No redirect link: classify from paynow response itself.
    const direct = classifyJuspayOutcome(payResult.status, payResult.text, payResult.json);
    if (direct.status !== "requires_action") return direct;
    return { status: "requires_action", message: "Payment submitted, awaiting confirmation" };
  }

  return followJuspay(input.fetch, postURL, `${MYNTRA_ORIGIN}/`);
}