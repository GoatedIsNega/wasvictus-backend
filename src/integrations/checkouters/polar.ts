import { baseHeaders, proxiedFetch, randHex, randUuid } from "@/integrations/checkouters/common";
import type { RawOutcome } from "@/models/checkouter";

type PolarInput = {
  readonly card: { readonly number: string; readonly cvv: string; readonly month: number; readonly year: number };
  readonly checkoutUrl: string;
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

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
}

function extractClientSecret(url: string): string {
  const match = url.match(/polar_c_[a-zA-Z0-9_]+/);
  return match?.[0] ?? url.trim();
}

export async function polarCheckout(input: PolarInput): Promise<RawOutcome> {
  const clientSecret = extractClientSecret(input.checkoutUrl);
  const headers = {
    ...baseHeaders(),
    Accept: "application/json, text/plain, */*",
    Origin: "https://polar.sh",
    Referer: "https://polar.sh/",
    "x-polar-client-version": "web/1cd308ca",
  };
  const checkoutResponse = await proxiedFetch(input.fetch, input.proxyUrl, `https://api.polar.sh/v1/checkouts/client/${clientSecret}`, {
    headers,
    signal: AbortSignal.timeout(20000),
  });
  const cdata = asRecord(await checkoutResponse.json().catch(() => ({})));
  if (checkoutResponse.status !== 200 || !cdata.id) {
    return { status: "failed", message: `Checkout fetch failed (HTTP ${checkoutResponse.status}). The checkout link may be invalid, expired, or the cart does not exist.` };
  }
  if (cdata.status === "confirmed" || cdata.status === "succeeded") {
    return { status: "succeeded", message: "Checkout is already confirmed/paid." };
  }
  const meta = asRecord(cdata.payment_processor_metadata);
  const pubKey = meta.publishable_key;
  if (typeof pubKey !== "string" || !pubKey || cdata.payment_processor !== "stripe") {
    return { status: "failed", message: "Publishable key not found or unsupported payment processor in checkout payload." };
  }
  const guid = randUuid();
  const muid = randUuid().replace(/-/g, "");
  const sid = randUuid().replace(/-/g, "");
  const clientSessionId = randUuid();
  const expiryYear = String(input.card.year).length === 2 ? `20${input.card.year}` : String(input.card.year);
  const email = (input.email ?? `buyer${Date.now()}@gmail.com`).trim();
  const name = (input.name ?? "@WASVICTUS").trim();
  const country = (input.country ?? String(asRecord(cdata.customer_billing_address).country ?? "US")).toUpperCase();

  const params = new URLSearchParams({
    "payment_method_data[billing_details][name]": name,
    "payment_method_data[billing_details][email]": email,
    "payment_method_data[billing_details][address][country]": country,
    "payment_method_data[type]": "card",
    "payment_method_data[card][number]": input.card.number.replace(/\s/g, ""),
    "payment_method_data[card][cvc]": input.card.cvv,
    "payment_method_data[card][exp_year]": expiryYear,
    "payment_method_data[card][exp_month]": String(Math.trunc(input.card.month)),
    "payment_method_data[allow_redisplay]": "unspecified",
    "payment_method_data[payment_user_agent]": "stripe.js/52bec4df19; stripe-js-v3/52bec4df19; payment-element; deferred-intent; autopm",
    "payment_method_data[referrer]": "https://polar.sh",
    "payment_method_data[client_attribution_metadata][client_session_id]": clientSessionId,
    "payment_method_data[client_attribution_metadata][merchant_integration_source]": "elements",
    "payment_method_data[client_attribution_metadata][merchant_integration_subtype]": "payment-element",
    "payment_method_data[client_attribution_metadata][merchant_integration_version]": "2021",
    "payment_method_data[client_attribution_metadata][payment_intent_creation_flow]": "deferred",
    "payment_method_data[client_attribution_metadata][payment_method_selection_flow]": "automatic",
    "payment_method_data[guid]": guid,
    "payment_method_data[muid]": muid,
    "payment_method_data[sid]": sid,
    "client_context[currency]": String(cdata.currency ?? "usd"),
    "client_context[mode]": "payment",
    key: pubKey,
    _stripe_version: "2025-09-30.clover",
  });
  if (input.addressLine1) params.set("payment_method_data[billing_details][address][line1]", input.addressLine1.trim());
  if (input.city) params.set("payment_method_data[billing_details][address][city]", input.city.trim());
  if (input.state) params.set("payment_method_data[billing_details][address][state]", input.state.trim());
  else if (country === "US") params.set("payment_method_data[billing_details][address][state]", "NY");
  if (input.postalCode) params.set("payment_method_data[billing_details][address][postal_code]", input.postalCode.trim());

  const tokenResponse = await proxiedFetch(input.fetch, input.proxyUrl, "https://api.stripe.com/v1/confirmation_tokens", {
    method: "POST",
    headers: {
      ...baseHeaders(),
      Accept: "application/json",
      "Content-Type": "application/x-www-form-urlencoded",
      Origin: "https://js.stripe.com",
      Referer: "https://js.stripe.com/",
    },
    body: params.toString(),
    signal: AbortSignal.timeout(20000),
  });
  const tokenData = asRecord(await tokenResponse.json().catch(() => ({})));
  if (tokenResponse.status !== 200 || typeof tokenData.id !== "string" || !tokenData.id) {
    return { status: "failed", message: String(asRecord(tokenData.error).message ?? "Failed to create Stripe confirmation_token.") };
  }
  const ctokenId = tokenData.id;

  const billingAddress: Record<string, string> = { country };
  if (input.addressLine1) billingAddress.line1 = input.addressLine1;
  if (input.postalCode) billingAddress.postal_code = input.postalCode;
  if (input.city) billingAddress.city = input.city;
  if (input.state) billingAddress.state = input.state;

  const confirmResponse = await proxiedFetch(input.fetch, input.proxyUrl, `https://api.polar.sh/v1/checkouts/client/${clientSecret}/confirm`, {
    method: "POST",
    headers: {
      ...baseHeaders(),
      Accept: "*/*",
      "Content-Type": "application/json",
      Origin: "https://polar.sh",
      Referer: "https://polar.sh/",
      "x-polar-client-version": "web/1cd308ca",
    },
    body: JSON.stringify({
      customer_email: email,
      customer_name: name,
      customer_billing_address: billingAddress,
      is_business_customer: false,
      locale: "en-US",
      custom_field_data: {},
      confirmation_token_id: ctokenId,
    }),
    signal: AbortSignal.timeout(20000),
  });
  const data = asRecord(await confirmResponse.json().catch(() => ({})));
  if (confirmResponse.status === 200) {
    if (data.status === "confirmed" || data.status === "succeeded") {
      return { status: "succeeded", message: "Payment completed successfully." };
    }
    if (String(data.status ?? "").includes("requires_action") || data.client_secret) {
      return { status: "requires_action", message: "Checkout requires additional authentication." };
    }
  }
  const error = asRecord(data.error);
  return { status: "failed", message: String(error.message ?? `Payment failed (HTTP ${confirmResponse.status}).`) };
}

export { randHex };