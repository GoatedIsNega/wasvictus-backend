import { baseHeaders, findSuccessUrl, proxiedFetch, randUuid, userAgent } from "@/integrations/checkouters/common";
import type { RawOutcome } from "@/models/checkouter";

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
}

function extractHppId(input: string): string {
  const trimmed = input.trim();
  const match = trimmed.match(/hpp_[A-Za-z0-9]+/);
  if (match?.[0]) return match[0];
  if (/^[A-Za-z0-9_]+$/.test(trimmed)) return trimmed;
  throw new Error("Could not find a valid Checkout.com HPP id in the provided URL. Expected something like https://pay.checkout.com/page/hpp_xxx");
}

function randId(length = 22): string {
  const chars = "abcdefghijklmnopqrstuvwxyz0123456789";
  let out = "";
  for (let index = 0; index < length; index += 1) {
    out += chars[Math.floor(Math.random() * chars.length)];
  }
  return out;
}

function formatYear(year: number): number {
  const raw = String(year);
  return Number(raw.length === 2 ? `20${raw}` : raw);
}

function buildSealedResult(requestId: string): string {
  const payload = {
    integrationType: "RiskJsStandalone",
    source: "riskjs",
    requestId,
    incognito: false,
    browserInfo: {
      userAgent,
      javascriptEnabled: true,
      language: "en-US",
      colorDepth: "24",
      screenHeight: "864",
      screenWidth: "1536",
    },
    timestamp: Date.now(),
    timezoneOffset: "-330",
    url: "https://risk.checkout.com/cdn/risk/3.3.0/agent/index.html",
    locationInfo: { timezone: "Asia/Kolkata" },
    deliveryMechanism: "ServerApi",
    virtualMachine: false,
    jailbroken: false,
    rooted: false,
    iframePaymentAllowed: true,
  };
  return Buffer.from(JSON.stringify(payload)).toString("base64");
}

function parsePageContext(html: string): Record<string, unknown> | undefined {
  try {
    const idx = html.indexOf("__NEXT_DATA__");
    if (idx === -1) return undefined;
    const start = html.indexOf(">", idx) + 1;
    const end = html.indexOf("</script>", start);
    if (start <= 0 || end === -1) return undefined;
    const parsed = asRecord(JSON.parse(html.slice(start, end)));
    const serialized = asRecord(asRecord(parsed.props).pageProps).paymentPageContextSerialized;
    if (typeof serialized !== "string" || !serialized) return undefined;
    return asRecord(JSON.parse(serialized));
  } catch {
    return undefined;
  }
}

const defaultFlags = [
  "analytics_observability_enabled",
  "get_with_public_key_enabled",
  "logs_observability_enabled",
  "risk_js_enabled",
  "use_billing_address_from_config_for_tokenization",
  "use_device_api_for_observability",
  "use_riskjs_v2",
  "use_stored_cards_with_remember_me",
  "use_url_hash_for_iframe_props",
];

export type CheckoutComInput = {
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

export async function checkoutComCheckout(input: CheckoutComInput): Promise<RawOutcome> {
  const hppId = extractHppId(input.checkoutUrl);
  const cardNumber = input.card.number.replace(/\s/g, "");
  const expMonth = Math.trunc(input.card.month);
  const expYear = formatYear(input.card.year);

  const pageResponse = await proxiedFetch(input.fetch, input.proxyUrl, `https://pay.checkout.com/page/${hppId}`, {
    headers: {
      "User-Agent": userAgent,
      Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
      "Accept-Language": "en-US,en;q=0.9",
    },
    signal: AbortSignal.timeout(15000),
  });
  if (pageResponse.status !== 200) {
    throw new Error(`Failed to load checkout page (HTTP ${pageResponse.status}).`);
  }
  const html = await pageResponse.text();
  const ctx = parsePageContext(html);
  if (!ctx) {
    return { status: "failed", message: "Could not read the checkout session from the page. The link may have expired or already been paid. Please generate a fresh Checkout.com link." };
  }
  const pk = ctx.pk;
  const paymentSession = asRecord(ctx.payment_session);
  const psId = paymentSession.id;
  const pss = paymentSession.payment_session_secret;
  let featureFlags = Array.isArray(ctx.feature_flags) ? (ctx.feature_flags as unknown[]) : [];
  const pageStatus = String(ctx.status ?? "");
  if (pageStatus && !/pending/i.test(pageStatus)) {
    return { status: "failed", message: `This checkout session cannot accept a payment (current status: ${pageStatus}). Please generate a fresh Checkout.com link.` };
  }
  if (typeof pk !== "string" || !pk || typeof psId !== "string" || !psId) {
    throw new Error("Missing publishable key or payment session id in page context.");
  }

  try {
    const deviceHeaders: Record<string, string> = {
      "User-Agent": userAgent,
      Accept: "*/*",
      "Content-Type": "application/json",
      Authorization: pk,
      "cko-service-name": "CheckoutWebComponents",
      "cko-service-version": "1.212.1",
      "cko-browser-session-id": randUuid(),
      Origin: "https://pay.checkout.com",
      Referer: `https://pay.checkout.com/page/${hppId}`,
    };
    if (typeof pss === "string" && pss) deviceHeaders["cko-payment-session-secret"] = pss;
    const deviceResponse = await proxiedFetch(input.fetch, input.proxyUrl, `https://devices.api.checkout.com/payment-sessions/${psId}`, {
      headers: deviceHeaders,
      signal: AbortSignal.timeout(15000),
    });
    const deviceData = asRecord(await deviceResponse.json().catch(() => ({})));
    if (Array.isArray(deviceData.feature_flags) && deviceData.feature_flags.length > 0) {
      featureFlags = deviceData.feature_flags;
    }
  } catch {
    void 0;
  }
  if (featureFlags.length === 0) featureFlags = defaultFlags;

  const billing = asRecord(asRecord(ctx.billing).address);
  const billingAddress = {
    zip: input.postalCode ?? String(billing.zip ?? ""),
    country: input.country ?? String(billing.country ?? "US"),
    address_line1: input.addressLine1 ?? String(billing.address_line1 ?? ""),
    city: input.city ?? String(billing.city ?? ""),
  };
  const holderName = input.name ?? String(asRecord(ctx.customer).name ?? "Card Holder");

  const tokenResponse = await proxiedFetch(input.fetch, input.proxyUrl, "https://card-acquisition-gateway.checkout.com/tokens", {
    method: "POST",
    headers: {
      "User-Agent": userAgent,
      Accept: "*/*",
      "Content-Type": "application/json",
      Authorization: `Bearer ${pk}`,
      Origin: "https://checkout-web-components.checkout.com",
      Referer: "https://checkout-web-components.checkout.com/pages/1.212.1/index.html",
    },
    body: JSON.stringify({
      type: "card",
      expiry_month: expMonth,
      expiry_year: expYear,
      cvv: input.card.cvv,
      number: cardNumber,
      name: holderName,
      billing_address: billingAddress,
      consumer_wallet: { settings: { preferred_locale: "en-GB" } },
    }),
    signal: AbortSignal.timeout(15000),
  });
  const tokenData = asRecord(await tokenResponse.json().catch(() => ({})));
  if (tokenResponse.status < 200 || tokenResponse.status >= 300 || typeof tokenData.token !== "string" || !tokenData.token) {
    return { status: "failed", message: String(tokenData.error_type ?? tokenData.message ?? "Card tokenization failed (invalid card details).") };
  }
  const token = tokenData.token;
  const binVal = String(tokenData.bin ?? cardNumber.slice(0, 8));

  let deviceSessionId: string | undefined;
  try {
    const fpRequestId = randId(22);
    const riskResponse = await proxiedFetch(input.fetch, input.proxyUrl, "https://risk.checkout.com/collect/fingerprint/v2?riskSdkVersion=3.3.0", {
      method: "PUT",
      headers: {
        "User-Agent": userAgent,
        Accept: "application/json",
        "Content-Type": "application/json",
        Authorization: pk,
        Origin: "https://risk.checkout.com",
        Referer: "https://risk.checkout.com/cdn/risk/3.3.0/agent/index.html",
      },
      body: JSON.stringify({
        fp_request_id: fpRequestId,
        integration_type: "RiskJsStandalone",
        card_token: null,
        collectors: [{ collector: "simple", sealed_result: buildSealedResult(fpRequestId) }],
      }),
      signal: AbortSignal.timeout(15000),
    });
    const riskData = asRecord(await riskResponse.json().catch(() => ({})));
    if (typeof riskData.device_session_id === "string") deviceSessionId = riskData.device_session_id;
  } catch {
    void 0;
  }

  const submitBody: Record<string, unknown> = {
    type: "card",
    card_metadata: { bin: binVal },
    source: { token },
    session_metadata: {
      internal_platform: { name: "CheckoutWebComponents", version: "1.212.1" },
      user_agent: userAgent,
      feature_flags: featureFlags,
      experiments: {},
    },
  };
  if (deviceSessionId) submitBody.risk = { device_session_id: deviceSessionId };

  const submitResponse = await proxiedFetch(input.fetch, input.proxyUrl, `https://devices.api.checkout.com/payment-sessions/${psId}/submit`, {
    method: "POST",
    headers: {
      "User-Agent": userAgent,
      Accept: "*/*",
      "Content-Type": "application/json",
      Authorization: pk,
      "cko-service-name": "CheckoutWebComponents",
      "cko-service-version": "1.212.1",
      Origin: "https://pay.checkout.com",
      Referer: `https://pay.checkout.com/page/${hppId}`,
    },
    body: JSON.stringify(submitBody),
    signal: AbortSignal.timeout(20000),
  });
  const pay = asRecord(await submitResponse.json().catch(() => ({})));
  const successUrl = typeof ctx.success_url === "string" ? ctx.success_url : findSuccessUrl(ctx);
  void successUrl;

  const status = String(pay.status ?? "");
  const links = asRecord(pay._links);
  const redirectUrl =
    String(asRecord(links.redirect).href ?? pay.redirect_url ?? asRecord(links["3ds"]).href ?? "");
  if (/pending/i.test(status) && redirectUrl) {
    return { status: "requires_action", message: "3D Secure authentication required." };
  }
  if (/^(authorized|captured|paid|card verified)$/i.test(status)) {
    return { status: "succeeded", message: "Payment completed successfully." };
  }
  if (/declined/i.test(status)) {
    return { status: "failed", message: String(pay.decline_reason ?? "Payment was declined by the processor.") };
  }
  if (/pending/i.test(status)) {
    return { status: "processing", message: "Payment is still processing." };
  }
  if (pay.error_type || pay.error_codes) {
    return { status: "failed", message: String(pay.error_type ?? "Payment could not be processed.") };
  }
  return { status: status ? status.toLowerCase() : "unknown", message: `Payment finished with status: ${status || "unknown"}` };
}

export { baseHeaders };