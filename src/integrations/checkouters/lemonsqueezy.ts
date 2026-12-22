import { baseHeaders, b64Json, proxiedFetch, randUuid, userAgent } from "@/integrations/checkouters/common";
import { payStripeIntentConfirm } from "@/integrations/checkouters/stripe-intent";
import type { RawOutcome } from "@/models/checkouter";

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
}

function parseDataPage(html: string): Record<string, unknown> | undefined {
  const match = html.match(/data-page="([^"]*)"/);
  if (!match?.[1]) return undefined;
  const decoded = match[1]
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">");
  try {
    return asRecord(JSON.parse(decoded));
  } catch {
    return undefined;
  }
}

function mergeCookies(jar: Map<string, string>, headers: Headers): void {
  const raw = headers.getSetCookie ? headers.getSetCookie() : [];
  const values = raw.length > 0 ? raw : headers.get("set-cookie") ? [headers.get("set-cookie") as string] : [];
  for (const value of values) {
    const pair = value.split(";")[0]?.trim();
    if (!pair) continue;
    const eq = pair.indexOf("=");
    if (eq > 0) jar.set(pair.slice(0, eq), pair.slice(eq + 1));
  }
}

function cookieHeader(jar: Map<string, string>): string {
  return [...jar.entries()].map(([k, v]) => `${k}=${v}`).join("; ");
}

export type LemonInput = {
  readonly checkoutUrl: string;
  readonly card: { readonly number: string; readonly cvv: string; readonly month: number; readonly year: number };
  readonly proxyUrl?: string;
  readonly fetch: typeof fetch;
  readonly email?: string;
  readonly name?: string;
  readonly country?: string;
  readonly postalCode?: string;
  readonly addressLine1?: string;
  readonly city?: string;
  readonly state?: string;
};

export async function lemonSqueezyCheckout(input: LemonInput): Promise<RawOutcome> {
  const parsedUrl = new URL(input.checkoutUrl);
  const origin = `${parsedUrl.protocol}//${parsedUrl.host}`;
  const jar = new Map<string, string>();
  let currentUrl = input.checkoutUrl;
  let pageStatus = 0;
  let bodyStr = "";

  for (let hop = 0; hop < 6; hop += 1) {
    const response = await proxiedFetch(input.fetch, input.proxyUrl, currentUrl, {
      headers: {
        ...baseHeaders(),
        Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,image/apng,*/*;q=0.8",
        "sec-fetch-dest": "document",
        "sec-fetch-mode": "navigate",
        "sec-fetch-site": "none",
        "upgrade-insecure-requests": "1",
        ...(jar.size > 0 ? { Cookie: cookieHeader(jar) } : {}),
      },
      redirect: "manual",
      signal: AbortSignal.timeout(20000),
    });
    mergeCookies(jar, response.headers);
    const location = response.headers.get("location");
    if ([301, 302, 303, 307, 308].includes(response.status) && location) {
      currentUrl = new URL(location, currentUrl).toString();
      continue;
    }
    pageStatus = response.status;
    bodyStr = await response.text();
    break;
  }

  if (
    [403, 429, 503].includes(pageStatus) &&
    /just a moment|cf-challenge|challenge-platform|attention required|cf-browser-verification/i.test(bodyStr)
  ) {
    return { status: "failed", message: `Cloudflare blocked the checkout page fetch (status ${pageStatus}). Provide a valid cf_clearance cookie and/or use a residential proxy.` };
  }

  const page = parseDataPage(bodyStr);
  if (!page && (pageStatus === 404 || !bodyStr.includes("data-page="))) {
    return { status: "failed", message: `No active cart found at this URL (HTTP ${pageStatus}). Pass a LemonSqueezy buy link like https://STORE.lemonsqueezy.com/checkout/buy/<variant-uuid>.` };
  }
  const props = asRecord(page?.props);
  const cart = asRecord(props.cart);
  const cartId = cart.id;
  const secret = cart.secret;
  const stripeKey = props.stripeKey;
  const xsrf = jar.get("XSRF-TOKEN") ? decodeURIComponent(jar.get("XSRF-TOKEN")!) : undefined;
  if (typeof cartId !== "string" || !cartId || typeof secret !== "string" || !secret || typeof stripeKey !== "string" || !stripeKey) {
    return { status: "failed", message: "Could not extract checkout session data (cart id / secret / Stripe key) from the page. The page may be behind Cloudflare or the URL is not a valid LemonSqueezy checkout." };
  }
  const authHeaders: Record<string, string> = {
    ...baseHeaders(),
    Accept: "application/json, text/plain, */*",
    "Content-Type": "application/json",
    Origin: "https://app.lemonsqueezy.com",
    Referer: "https://app.lemonsqueezy.com/",
    "sec-fetch-dest": "empty",
    "sec-fetch-mode": "cors",
    "sec-fetch-site": "same-site",
    "x-secret": secret,
    ...(xsrf ? { "x-xsrf-token": xsrf } : {}),
    ...(jar.size > 0 ? { Cookie: cookieHeader(jar) } : {}),
  };
  const authResponse = await proxiedFetch(input.fetch, input.proxyUrl, `${origin}/checkout/authorize?cart=${encodeURIComponent(cartId)}`, {
    method: "POST",
    headers: authHeaders,
    body: "{}",
    signal: AbortSignal.timeout(20000),
  });
  mergeCookies(jar, authResponse.headers);
  const authData = asRecord(await authResponse.json().catch(() => ({})));
  const clientSecret = authData.client_secret;
  if (authResponse.status !== 200 || typeof clientSecret !== "string" || !clientSecret) {
    return { status: "failed", message: `Failed to authorize the cart with LemonSqueezy (HTTP ${authResponse.status}). ${String(authData.message ?? "No client_secret returned.")}` };
  }
  const idx = clientSecret.indexOf("_secret_");
  if (idx === -1) {
    return { status: "failed", message: "Malformed client_secret from LemonSqueezy." };
  }
  const intentId = clientSecret.slice(0, idx);

  return payStripeIntentConfirm(input, stripeKey, intentId, clientSecret, `${origin}/checkout`, origin, {
    addressLine1: input.addressLine1,
    city: input.city,
    state: input.state,
    postalCode: input.postalCode,
  });
}

export { randUuid, b64Json, userAgent };