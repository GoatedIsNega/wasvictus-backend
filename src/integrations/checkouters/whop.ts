import { createHash, randomInt, randomUUID } from "node:crypto";
import { proxiedFetch } from "@/integrations/checkouters/common";
import type { RawOutcome } from "@/models/checkouter";

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
}

const btApiKeyFallback = "key_prod_us_pub_Ew4Bw1f81FPoqphvpuX1VR";
const btContainerFallback = "/card-assembly/cda4721bfd122ff8420a0bf4f47ea32e14125ef7d90d933bacb1a0b7fa9e82dd/";
const btSessionsUrl = "https://js.basistheory.com/api/sessions";
const btTokensUrl = "https://js.basistheory.com/api/tokens";
const whopApi = "https://whop.com/api/v1";
const whopSite = "https://whop.com";
const apiVersionDate = "2026-08-21";

const firstNames = ["james", "john", "robert", "michael", "william", "david", "richard", "joseph", "thomas", "charles", "emma", "olivia", "ava", "isabella", "sophia", "mia", "charlotte", "amelia", "harper", "evelyn"];
const lastNames = ["smith", "johnson", "williams", "brown", "jones", "garcia", "miller", "davis", "wilson", "taylor", "anderson", "thomas", "jackson", "white", "harris", "martin"];
const domains = ["gmail.com", "yahoo.com", "outlook.com", "hotmail.com", "icloud.com"];
const uaPool = [
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0.0.0 Safari/537.36",
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36",
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0.0.0 Safari/537.36",
];
const tzPool: ReadonlyArray<readonly [string, number]> = [
  ["America/New_York", -300],
  ["America/Chicago", -360],
  ["America/Denver", -420],
  ["America/Los_Angeles", -480],
];
const screens: ReadonlyArray<readonly [number, number, number, number]> = [
  [1920, 1080, 1920, 1040],
  [1366, 768, 1366, 728],
  [1536, 864, 1536, 824],
];
const usAddresses: ReadonlyArray<readonly [string, string, string]> = [
  ["New York", "NY", "10001"],
  ["Los Angeles", "CA", "90001"],
  ["Chicago", "IL", "60601"],
  ["Houston", "TX", "77002"],
];

type Profile = { ua: string; tzName: string; tzOff: number; sw: number; sh: number; aw: number; ah: number; hw: number; mem: number };

function pick<T>(list: readonly T[]): T {
  return list[randomInt(0, list.length)] as T;
}

function randProfile(): Profile {
  const ua = pick(uaPool);
  const [tzName, tzOff] = pick(tzPool);
  const [sw, sh, aw, ah] = pick(screens);
  return {
    ua,
    tzName: tzName ?? "America/New_York",
    tzOff: tzOff ?? -300,
    sw: sw ?? 1920,
    sh: sh ?? 1080,
    aw: aw ?? 1920,
    ah: ah ?? 1040,
    hw: pick([4, 6, 8, 12, 16]),
    mem: pick([4, 8, 16]),
  };
}

function randIdentity(): { first: string; last: string; email: string } {
  const first = pick(firstNames).replace(/^./, (c) => c.toUpperCase());
  const last = pick(lastNames).replace(/^./, (c) => c.toUpperCase());
  const tag = Array.from({ length: randomInt(2, 6) }, () => String(randomInt(0, 10))).join("");
  return { first, last, email: `${first.toLowerCase()}${last.toLowerCase()}${tag}@${pick(domains)}` };
}

function deviceInfo(profile: Profile): Record<string, unknown> {
  return {
    uaBrands: [
      { brand: "Not?A_Brand", version: "8" },
      { brand: "Chromium", version: "141" },
      { brand: "Google Chrome", version: "141" },
    ],
    uaMobile: false,
    uaPlatform: "Windows",
    languages: ["en-US", "en"],
    timeZone: profile.tzName,
    cookiesEnabled: true,
    localStorageEnabled: true,
    sessionStorageEnabled: true,
    platform: "Win32",
    hardwareConcurrency: profile.hw,
    deviceMemoryGb: profile.mem,
    screenWidth: profile.sw,
    screenHeight: profile.sh,
    screenAvailWidth: profile.aw,
    screenAvailHeight: profile.ah,
    innerWidth: profile.sw,
    innerHeight: profile.sh - 100,
    devicePixelRatio: 1,
    maxTouchPoints: 0,
    network: {},
    plugins: [],
    mimeTypes: [],
    webdriver: false,
    suspectedHeadless: false,
    webglVendor: "Google Inc. (Intel)",
    webglRenderer: "ANGLE (Intel, Intel(R) UHD Graphics Direct3D11 vs_5_0 ps_5_0)",
  };
}

function baseHeaders(profile: Profile, referer: string, release: string, ssk: string): Record<string, string> {
  const trace = randomUUID().replace(/-/g, "");
  const span = trace.slice(0, 16);
  const headers: Record<string, string> = {
    accept: "*/*",
    "accept-language": "en-US,en;q=0.9",
    "api-version-date": apiVersionDate,
    origin: whopSite,
    referer,
    "sec-fetch-dest": "empty",
    "sec-fetch-mode": "cors",
    "sec-fetch-site": "same-origin",
    priority: "u=1, i",
    "sentry-trace": `${trace}-${span}-1`,
    baggage: `sentry-environment=production,sentry-release=${release},sentry-public_key=c6989961c9181cc2db941b290d874f29,sentry-trace_id=${trace},sentry-org_id=1320754,sentry-sampled=true,sentry-sample_rand=0.5,sentry-sample_rate=1`,
    "whop-private-schema": "true",
    "x-fern-language": "JavaScript",
    "x-fern-runtime": "browser",
    "x-fern-runtime-version": profile.ua,
    "user-agent": profile.ua,
  };
  if (ssk) headers["x-ssk"] = ssk;
  return headers;
}

function btHeaders(profile: Profile, btKey: string): Record<string, string> {
  return {
    accept: "application/json",
    "accept-language": "en-US,en;q=0.9",
    "content-type": "application/json",
    origin: "https://js.basistheory.com",
    referer: "https://js.basistheory.com/",
    "sec-fetch-dest": "empty",
    "sec-fetch-mode": "cors",
    "sec-fetch-site": "same-origin",
    "user-agent": profile.ua,
    "bt-api-key": btKey,
  };
}

function extractDynamic(html: string): {
  planId?: string;
  accountId?: string;
  btKey?: string;
  container?: string;
  release: string;
} {
  const planMatch = html.match(/plan_[a-zA-Z0-9]+/);
  const accountMatch = html.match(/biz_[a-zA-Z0-9]+/);
  const btKeyMatch = html.match(/key_prod_us_pub_[a-zA-Z0-9]+/);
  const containerMatch = html.match(/\/card-assembly\/[A-Za-z0-9]+\//);
  const releaseMatch = html.match(/"release":"([a-f0-9]{40})"/) ?? html.match(/"buildId":"([a-f0-9]{40})"/);
  return {
    planId: planMatch?.[0],
    accountId: accountMatch?.[0],
    btKey: btKeyMatch?.[0],
    container: containerMatch?.[0],
    release: releaseMatch?.[1] ?? "unknown",
  };
}

function parseCheckoutUrl(url: string): { planId?: string; sessionId?: string } {
  try {
    const parsed = new URL(url);
    let planId: string | undefined;
    for (const part of parsed.pathname.split("/")) {
      if (part.startsWith("plan_")) {
        planId = part;
        break;
      }
    }
    return { planId, sessionId: parsed.searchParams.get("session") ?? undefined };
  } catch {
    return {};
  }
}

function productPlanFromSlug(html: string, url: string): string | undefined {
  let parts: string[];
  try {
    parts = new URL(url).pathname.split("/").filter(Boolean);
  } catch {
    return undefined;
  }
  const idx = parts.indexOf("products");
  if (idx === -1 || idx + 1 >= parts.length) return undefined;
  const slug = parts[idx + 1];
  if (!slug) return undefined;
  const routeIdx = html.indexOf(`route:"${slug}"`);
  if (routeIdx === -1) return undefined;
  let tail = html.slice(routeIdx, routeIdx + 12000);
  const stop = tail.indexOf('{id:"prod_');
  if (stop > 0) tail = tail.slice(0, stop);
  const match = tail.match(/defaultPlan:\$R\[\d+\]=\{id:"(plan_[A-Za-z0-9]+)"/);
  return match?.[1];
}

function getMessage(response: Record<string, unknown>): string {
  const payment = asRecord(response.payment);
  for (const key of ["last_confirmation_error", "last_confirm_error"]) {
    const err = asRecord(response[key]);
    if (typeof err.message === "string" && err.message) return err.message;
  }
  for (const key of ["last_payment_error", "error"]) {
    const err = asRecord(payment[key]);
    if (typeof err.message === "string" && err.message) return err.message;
  }
  if (typeof payment.decline_code === "string") return String(payment.message ?? payment.decline_code);
  if (typeof payment.status === "string" && /failed|declined|canceled/i.test(payment.status)) {
    return String(payment.message ?? payment.status);
  }
  const status = String(response.status ?? "");
  if (/failed|declined|canceled/i.test(status)) return String(response.message ?? status);
  return "";
}

export type WhopInput = {
  readonly checkoutUrl: string;
  readonly card: { readonly number: string; readonly cvv: string; readonly month: number; readonly year: number };
  readonly proxyUrl?: string;
  readonly fetch: typeof fetch;
  readonly email?: string;
};

export async function whopCheckout(input: WhopInput): Promise<RawOutcome> {
  let url = input.checkoutUrl.trim();
  if (!url.startsWith("http")) url = `https://${url}`;
  let hostname = "";
  try {
    hostname = new URL(url).hostname;
  } catch {
    return { status: "failed", message: "Invalid Whop checkout link." };
  }
  if (!hostname.includes(".")) {
    return { status: "failed", message: "Invalid Whop checkout link." };
  }

  const cc = input.card.number.replace(/\s/g, "");
  const mm = String(input.card.month).padStart(2, "0");
  const yyRaw = String(input.card.year);
  const yy = yyRaw.length === 2 ? `20${yyRaw}` : yyRaw;
  const cvc = input.card.cvv;

  const profile = randProfile();
  const identity = randIdentity();
  const email = input.email?.trim() || identity.email;
  const address = pick(usAddresses);
  const billing = {
    country: "US",
    line1: `${randomInt(100, 9999)} Main St`,
    city: address[0],
    state: address[1],
    postal_code: address[2],
  };
  const referer = url;
  let affiliate = "";
  try {
    affiliate = new URL(url).searchParams.get("a") ?? "";
  } catch {
    void 0;
  }

  let html: string;
  try {
    const pageResponse = await proxiedFetch(input.fetch, input.proxyUrl, url, {
      headers: {
        accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
        "accept-language": "en-US,en;q=0.9",
        "cache-control": "max-age=0",
        "sec-fetch-dest": "document",
        "sec-fetch-mode": "navigate",
        "sec-fetch-site": "same-origin",
        "sec-fetch-user": "?1",
        "upgrade-insecure-requests": "1",
        "user-agent": profile.ua,
      },
      signal: AbortSignal.timeout(30000),
    });
    html = await pageResponse.text();
  } catch {
    return { status: "failed", message: "REQUEST_ERROR" };
  }

  const dynamic = extractDynamic(html);
  const btKey = dynamic.btKey || btApiKeyFallback;
  let planId = dynamic.planId;
  let accountId = dynamic.accountId;
  if (!planId) planId = parseCheckoutUrl(url).planId;
  const slugPlan = productPlanFromSlug(html, url);
  if (slugPlan) planId = slugPlan;
  if (!planId || !accountId) {
    return { status: "failed", message: "Missing plan/account in checkout page." };
  }

  const headersBase = baseHeaders(profile, referer, dynamic.release, "");
  const jsonHeaders = { ...headersBase, "content-type": "application/json" };

  await proxiedFetch(input.fetch, input.proxyUrl, `${whopApi}/users/me`, { headers: headersBase, signal: AbortSignal.timeout(30000) }).catch(() => undefined);

  const sessionBody: Record<string, unknown> = {
    items: [{ plan: planId, quantity: 1 }],
    buyer_email: email,
    mode: "payment",
    payment_method_types: ["card"],
    attribution: { source: "product_page_direct" },
    tracking_link_ids_by_account: {},
  };
  if (affiliate) sessionBody.affiliate_code = affiliate;
  const sessionResponse = await proxiedFetch(input.fetch, input.proxyUrl, `${whopApi}/checkout_sessions`, {
    method: "POST",
    headers: jsonHeaders,
    body: JSON.stringify(sessionBody),
    signal: AbortSignal.timeout(30000),
  });
  const cs = asRecord(await sessionResponse.json().catch(() => ({})));
  if (sessionResponse.status >= 400 || typeof cs.id !== "string" || !cs.id) {
    return { status: "failed", message: getMessage(cs) || `Checkout session failed (HTTP ${sessionResponse.status}).` };
  }
  const chsId = cs.id;
  const clientSecret = String(cs.client_secret ?? "");
  accountId = String(asRecord(cs.seller).id ?? accountId);

  await proxiedFetch(
    input.fetch,
    input.proxyUrl,
    `${whopApi}/payment_method_types?account_id=${encodeURIComponent(accountId)}&surface=direct_checkout&plan_id=${encodeURIComponent(planId)}`,
    { headers: headersBase, signal: AbortSignal.timeout(30000) },
  ).catch(() => undefined);
  await proxiedFetch(input.fetch, input.proxyUrl, `${whopApi}/checkout_sessions/${chsId}/calculate_breakdown`, {
    method: "POST",
    headers: jsonHeaders,
    body: JSON.stringify({
      client_secret: clientSecret,
      supports_buyer_fee: true,
      address_line1: billing.line1,
      address_city: billing.city,
      address_state: billing.state,
      address_province: billing.state,
      address_postal_code: billing.postal_code,
      address_country: billing.country,
    }),
    signal: AbortSignal.timeout(30000),
  }).catch(() => undefined);

  const btResponse = await proxiedFetch(input.fetch, input.proxyUrl, btSessionsUrl, {
    method: "POST",
    headers: btHeaders(profile, btKey),
    body: JSON.stringify({ deviceInfo: deviceInfo(profile) }),
    signal: AbortSignal.timeout(30000),
  });
  const btData = asRecord(await btResponse.json().catch(() => ({})));
  const nonce = String(btData.nonce ?? "");
  const ssk = String(btData.session_key ?? "");
  if (!nonce) {
    return { status: "failed", message: "Basis Theory session failed." };
  }

  const containerResponse = await proxiedFetch(input.fetch, input.proxyUrl, `${whopApi}/payment_method_types/card/session`, {
    method: "POST",
    headers: baseHeaders(profile, referer, dynamic.release, ssk),
    body: JSON.stringify({ account_id: accountId, origin: whopSite, nonce }),
    signal: AbortSignal.timeout(30000),
  });
  const containerData = asRecord(await containerResponse.json().catch(() => ({})));
  let container = String(asRecord(containerData.session).container ?? "");
  if (container) {
    if (!container.startsWith("/")) container = `/${container}`;
    if (!container.endsWith("/")) container += "/";
  }
  if (!container) {
    container = `/card-assembly/${createHash("sha256").update(nonce).digest("hex")}/`;
  }
  if (!container) container = btContainerFallback;

  const expires = new Date(Date.now() + 5 * 60 * 1000).toISOString().replace(/\.\d{3}Z$/, ".000Z");
  const tokenResponse = await proxiedFetch(input.fetch, input.proxyUrl, btTokensUrl, {
    method: "POST",
    headers: btHeaders(profile, btKey),
    body: JSON.stringify({
      type: "card",
      containers: [container],
      expiresAt: expires,
      data: { number: cc, expiration_month: Number(mm), expiration_year: Number(yy), cvc },
    }),
    signal: AbortSignal.timeout(30000),
  });
  const tokenData = asRecord(await tokenResponse.json().catch(() => ({})));
  const cardToken = String(tokenData.id ?? tokenData.token ?? "");
  if (!cardToken) {
    return { status: "failed", message: getMessage(tokenData) || "No card token." };
  }

  const ctHeaders = { ...baseHeaders(profile, referer, dynamic.release, ssk), authorization: "Bearer public", "content-type": "application/json" };
  const ctResponse = await proxiedFetch(input.fetch, input.proxyUrl, `${whopApi}/confirmation_tokens`, {
    method: "POST",
    headers: ctHeaders,
    body: JSON.stringify({
      account_id: accountId,
      payment_method: { type: "card", category: "card", card: { token: cardToken } },
      billing_details: {
        email,
        name: `${identity.first} ${identity.last}`,
        address: {
          country: billing.country,
          line1: billing.line1,
          city: billing.city,
          state: billing.state,
          postal_code: billing.postal_code,
        },
      },
      return_url: url,
      setup_future_usage: "off_session",
      browser_info: {
        platform: "Win32",
        color_depth: 24,
        screen_height: profile.sh,
        screen_width: profile.sw,
        javascript_enabled: true,
        language: "en-US",
        java_enabled: false,
        browser_time_difference: profile.tzOff,
      },
    }),
    signal: AbortSignal.timeout(30000),
  });
  const ct = asRecord(await ctResponse.json().catch(() => ({})));
  const ctokId = String(ct.id ?? "");
  if (!ctokId) {
    return { status: "failed", message: getMessage(ct) || "No confirmation token." };
  }

  const confirmResponse = await proxiedFetch(input.fetch, input.proxyUrl, `${whopApi}/checkout_sessions/${chsId}/confirm`, {
    method: "POST",
    headers: jsonHeaders,
    body: JSON.stringify({
      client_secret: clientSecret,
      confirmation_token: ctokId,
      attestations: { tos_accepted: true },
    }),
    signal: AbortSignal.timeout(30000),
  });
  const conf = asRecord(await confirmResponse.json().catch(() => ({})));
  const firstMsg = getMessage(conf);
  if (firstMsg) {
    return { status: /3d/i.test(firstMsg) ? "requires_action" : "failed", message: firstMsg };
  }

  for (let i = 0; i < 12; i += 1) {
    const pollResponse = await proxiedFetch(
      input.fetch,
      input.proxyUrl,
      `${whopApi}/checkout_sessions/${chsId}?client_secret=${encodeURIComponent(clientSecret)}&expand[]=payment`,
      { headers: headersBase, signal: AbortSignal.timeout(30000) },
    );
    const cs2 = asRecord(await pollResponse.json().catch(() => ({})));
    const msg = getMessage(cs2);
    if (msg) {
      return { status: /3d/i.test(msg) ? "requires_action" : "failed", message: msg };
    }
    const nextAction = asRecord(cs2.next_action);
    if (["use_stripe_sdk", "redirect_to_url", "3ds"].includes(String(nextAction.type ?? ""))) {
      return { status: "requires_action", message: "3D Secure" };
    }
    const payment = asRecord(cs2.payment);
    const payStatus = String(payment.status ?? "").toLowerCase();
    if (payStatus === "succeeded" || payStatus === "paid") {
      return { status: "succeeded", message: "Payment completed successfully." };
    }
    if (payStatus === "requires_action" || payStatus === "requires_confirmation") {
      return { status: "requires_action", message: "3D Secure / Processing" };
    }
    if (payStatus === "failed" || payStatus === "declined" || payStatus === "canceled") {
      return { status: "failed", message: String(payment.message ?? payStatus) };
    }
    await new Promise((resolve) => setTimeout(resolve, 2000));
  }
  return { status: "processing", message: "Open/Processing" };
}