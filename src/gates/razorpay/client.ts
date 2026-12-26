import {
  createFingerprint,
  randomId,
  riskToken,
  userFingerprintCookie,
} from "@/gates/razorpay/fingerprint";
import type { Fingerprint } from "@/gates/razorpay/fingerprint";

const keylessHeader =
  "api_v1:KzXmzqcw1by1S44tb/N9WQhWtUHwmy9yqkl9Izr3C8P2s1A1bpGkvmj5TLmZPZYlEdB9Hm+TQyEMj5G+yfOB6B9yqhItUQ==";

const countryCurrency: Readonly<Record<string, string>> = {
  US: "USD", GB: "GBP", CA: "CAD", AU: "AUD", JP: "JPY",
  CN: "CNY", IN: "INR", DE: "EUR", FR: "EUR", IT: "EUR",
  ES: "EUR", NL: "EUR", BR: "BRL", MX: "MXN", KR: "KRW",
  SG: "SGD", HK: "HKD", NZ: "NZD", SE: "SEK", NO: "NOK",
  DK: "DKK", CH: "CHF", PL: "PLN", CZ: "CZK", HU: "HUF",
  RO: "RON", TH: "THB", MY: "MYR", PH: "PHP", ID: "IDR",
  VN: "VND", ZA: "ZAR", AE: "AED", SA: "SAR", QA: "QAR",
  KW: "KWD", BH: "BHD", OM: "OMR", EG: "EGP", NG: "NGN",
  KE: "KES", GH: "GHS", PK: "PKR", BD: "BDT", LK: "LKR",
  NP: "NPR", RU: "RUB", UA: "UAH", TR: "TRY", IL: "ILS",
  CL: "CLP", CO: "COP", PE: "PEN", AR: "ARS",
};

export type RazorpayOrder = {
  readonly id: string;
  readonly amount: number;
  readonly currency: string;
};

export type IinData = {
  readonly network?: string;
  readonly type?: string;
  readonly country?: string;
  readonly international?: boolean;
  readonly dccBlacklisted?: boolean;
};

export type ForexData = {
  readonly currencyRequestId?: string;
};

export type PaymentOutcome =
  | { readonly kind: "success"; readonly paymentId?: string }
  | { readonly kind: "auth"; readonly paymentId: string; readonly authUrl: string }
  | { readonly kind: "failed"; readonly description: string; readonly reason: string };

export type AuthOutcome =
  | { readonly kind: "success"; readonly paymentId?: string }
  | { readonly kind: "challenge"; readonly description: string }
  | { readonly kind: "failed"; readonly description: string; readonly reason: string };

export type RazorpayClient = {
  readonly fingerprint: Fingerprint;
  readonly checkoutId: string;
  readonly sessionToken: string;
  readonly keyId: string;
  readonly order: RazorpayOrder;
  readonly iin: IinData;
  readonly forex?: ForexData;
  readonly pay: (card: { number: string; cvv: string; month: number; year: number }) => Promise<PaymentOutcome>;
  readonly completeAuth: (authUrl: string, paymentId: string) => Promise<AuthOutcome>;
  readonly cancelPayment: (paymentId: string) => Promise<{ description: string; reason: string } | undefined>;
};

type ClientDeps = {
  readonly fetch: typeof fetch;
  readonly proxyUrl?: string;
  readonly order: RazorpayOrder;
  readonly sessionToken: string;
  readonly keyId: string;
  readonly fingerprint: Fingerprint;
  readonly checkoutId: string;
  readonly iin: IinData;
  readonly forex?: ForexData;
};

function baseHeaders(fingerprint: Fingerprint): Record<string, string> {
  const languages = fingerprint.languages;
  const acceptLanguage = [
    languages[0] ?? "en-US",
    ...languages.slice(1).map((language, index) => `${language};q=0.${9 - index}`),
  ].join(",");
  return {
    accept: "text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,image/apng,*/*;q=0.8,application/signed-exchange;v=b3;q=0.7",
    "accept-language": acceptLanguage,
    "user-agent": fingerprint.userAgent,
    "sec-ch-ua": `"Not:A-Brand";v="99", "Google Chrome";v="${fingerprint.chromeVersion}", "Chromium";v="${fingerprint.chromeVersion}"`,
    "sec-ch-ua-mobile": "?0",
    "sec-ch-ua-platform": `"${fingerprint.osPlatform}"`,
  };
}

function createRequester(fetchImpl: typeof fetch, proxyUrl: string | undefined) {
  return async (input: string, init: RequestInit = {}): Promise<Response> => {
    if (!proxyUrl) {
      return fetchImpl(input, init);
    }
    return fetchImpl(input, { ...init, proxy: proxyUrl } as RequestInit & { proxy: string });
  };
}

function extractFailDescription(text: string): string | undefined {
  const trimmed = text.trim();
  if (!trimmed) return undefined;
  try {
    const parsed = JSON.parse(trimmed) as Record<string, unknown>;
    const error = parsed.error;
    if (error && typeof error === "object") {
      const record = error as Record<string, unknown>;
      if (typeof record.description === "string" && record.description.trim()) {
        return record.description.trim();
      }
    }
    if (typeof parsed.description === "string" && parsed.description.trim()) {
      return parsed.description.trim();
    }
  } catch {
    const match =
      trimmed.match(/"description"\s*:\s*"([^"]+)"/) ??
      trimmed.match(/"message"\s*:\s*"([^"]+)"/);
    if (match?.[1]) {
      return match[1].trim();
    }
  }
  return undefined;
}

export async function createRazorpayClient(deps: ClientDeps): Promise<RazorpayClient> {
  const request = createRequester(deps.fetch, deps.proxyUrl);
  const headers = baseHeaders(deps.fingerprint);
  const orderId = deps.order.id;

  const cancelPayment = async (paymentId: string) => {
    const url = new URL(`https://api.razorpay.com/v1/standard_checkout/payments/${paymentId}/cancel`);
    url.searchParams.set("x_entity_id", orderId);
    url.searchParams.set("session_token", deps.sessionToken);
    url.searchParams.set("key_id", deps.keyId);
    try {
      const response = await request(url.toString(), {
        headers: {
          ...headers,
          "content-type": "application/x-www-form-urlencoded",
          "x-session-token": deps.sessionToken,
          origin: "https://api.razorpay.com",
          referer: "https://api.razorpay.com/",
        },
      });
      const payload = (await response.json()) as Record<string, unknown>;
      const error = payload.error;
      if (error && typeof error === "object") {
        const record = error as Record<string, unknown>;
        return {
          description: typeof record.description === "string" ? record.description : "Payment Failed",
          reason: typeof record.reason === "string" ? record.reason : "unknown",
        };
      }
      return undefined;
    } catch {
      return { description: "Connection failed", reason: "connection_error" };
    }
  };

  const checkHtmlResult = (html: string): AuthOutcome | undefined => {
    // Parse the embedded `var data` first: Razorpay carries the real human
    // reason there even when the page also renders `class="show f"`.
    const match = html.match(/var data = (\{.*?\});/s);
    if (match?.[1]) {
      const dataString = match[1].trim();
      if (dataString === "{}") {
        return { kind: "failed", description: "Payment Failed", reason: "empty_data" };
      }
      try {
        const data = JSON.parse(dataString) as Record<string, unknown>;
        const paymentId = data.razorpay_payment_id;
        if (typeof paymentId === "string") {
          return { kind: "success", paymentId };
        }
        const error = data.error;
        if (error && typeof error === "object") {
          const record = error as Record<string, unknown>;
          const description =
            typeof record.description === "string" && record.description.trim()
              ? record.description.trim()
              : "Payment Failed";
          return {
            kind: "failed",
            description,
            reason: typeof record.reason === "string" ? record.reason : "unknown",
          };
        }
      } catch {
        void 0;
      }
    }
    if (html.includes('class="show s"')) {
      const successMatch = html.match(/var data = (\{[^;]*\});/);
      if (successMatch?.[1]) {
        try {
          const data = JSON.parse(successMatch[1]) as Record<string, unknown>;
          const paymentId = data.razorpay_payment_id;
          if (typeof paymentId === "string") {
            return { kind: "success", paymentId };
          }
        } catch {
          return { kind: "success" };
        }
      }
      return { kind: "success" };
    }
    if (html.includes('class="show f"')) {
      const description = extractFailDescription(html);
      if (description) {
        return { kind: "failed", description, reason: "show_f" };
      }
      return { kind: "failed", description: "Payment Failed", reason: "show_f" };
    }
    return undefined;
  };

  const finalize = async (result: AuthOutcome, paymentId: string): Promise<AuthOutcome> => {
    if (result.kind === "success") {
      return result;
    }
    if (result.kind === "failed" && (result.reason === "show_f" || result.reason === "empty_data")) {
      const cancelled = await cancelPayment(paymentId);
      if (cancelled) {
        return { kind: "failed", description: cancelled.description, reason: cancelled.reason };
      }
      return { kind: "failed", description: "Payment Failed", reason: "unknown" };
    }
    return result;
  };

  const pollAuth = async (authUrl: string, paymentId: string): Promise<AuthOutcome | undefined> => {
    const pollUrls = [
      authUrl,
      `https://api.razorpay.com/pg_router/v1/payments/${paymentId}/authenticate`,
    ];
    for (let attempt = 0; attempt < 15; attempt += 1) {
      await new Promise((resolve) => setTimeout(resolve, 1000));
      let html: string | undefined;
      for (const pollUrl of pollUrls) {
        try {
          const response = await request(pollUrl, {
            headers: {
              ...headers,
              accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
              referer: authUrl,
            },
          });
          html = await response.text();
          break;
        } catch {
          continue;
        }
      }
      if (html === undefined) {
        continue;
      }
      const result = checkHtmlResult(html);
      if (result) {
        return finalize(result, paymentId);
      }
      const lower = html.toLowerCase();
      if (lower.includes("processing") && lower.includes("please wait")) {
        continue;
      }
      if (["creq", "challenge", "pareq", "acsurl", "3dsecure"].some((token) => lower.includes(token))) {
        return { kind: "challenge", description: "3DS Challenge Required" };
      }
      if (lower.includes("otp") && ["enter", "verify", "input"].some((token) => lower.includes(token))) {
        return { kind: "challenge", description: "OTP Verification Required" };
      }
      if (lower.includes("successful")) {
        return { kind: "success" };
      }
      if (lower.includes("failed") || lower.includes("declined")) {
        return { kind: "failed", description: "Payment Failed", reason: "declined" };
      }
    }
    return undefined;
  };

  const completeAuth = async (authUrl: string, paymentId: string): Promise<AuthOutcome> => {
    let response: Response;
    try {
      response = await request(authUrl, {
        method: "POST",
        headers: {
          "content-type": "application/x-www-form-urlencoded",
          origin: "https://api.razorpay.com",
          referer: authUrl,
        },
        body: new URLSearchParams({
          user_risk_providers_token: riskToken(deps.fingerprint, deps.checkoutId),
        }).toString(),
      });
    } catch {
      return { kind: "failed", description: "Connection failed", reason: "connection_error" };
    }

    let html = await response.text();
    const first = checkHtmlResult(html);
    if (first) {
      return finalize(first, paymentId);
    }

    if (html.includes("form3")) {
      const form4 = html.match(
        /<form[^>]*id="form4"[^>]*action="([^"]*)"[^>]*>.*?<input[^>]*name="threeDSMethodData"[^>]*value="([^"]*)"/s,
      );
      if (form4?.[1] && form4[2] !== undefined) {
        try {
          await request(form4[1], {
            method: "POST",
            headers: { origin: "https://api.razorpay.com", referer: authUrl },
            body: new URLSearchParams({ threeDSMethodData: form4[2] }).toString(),
          });
        } catch {
          void 0;
        }
      }
      const form3Data = new URLSearchParams({
        browser_java_enabled: "false",
        browser_javascript_enabled: "true",
        browser_timezone_offset: String(deps.fingerprint.timezoneOffset),
        browser_color_depth: String(deps.fingerprint.colorDepth),
        browser_screen_width: String(deps.fingerprint.screenWidth),
        browser_screen_height: String(deps.fingerprint.screenHeight),
        browser_language: deps.fingerprint.languages[0] ?? "en-US",
        auth_step: "3ds2Auth",
        user_risk_providers_token: riskToken(deps.fingerprint, deps.checkoutId),
      });
      try {
        const second = await request(authUrl, {
          method: "POST",
          headers: {
            "content-type": "application/x-www-form-urlencoded",
            origin: "https://api.razorpay.com",
            referer: authUrl,
          },
          body: form3Data.toString(),
        });
        html = await second.text();
        const result = checkHtmlResult(html);
        if (result) {
          return finalize(result, paymentId);
        }
      } catch {
        return { kind: "failed", description: "AUTH_3DS_CONNECTION_FAILED", reason: "connection_error" };
      }
    }

    const lower = html.toLowerCase();
    if (["creq", "challenge", "pareq", "acsurl", "3dsecure"].some((token) => lower.includes(token))) {
      return { kind: "challenge", description: "3DS Challenge Required" };
    }
    if (lower.includes("otp") && ["enter", "verify", "input"].some((token) => lower.includes(token))) {
      return { kind: "challenge", description: "OTP Verification Required" };
    }
    if (lower.includes("processing") && lower.includes("please wait")) {
      const polled = await pollAuth(authUrl, paymentId);
      if (polled) {
        return polled;
      }
      return { kind: "failed", description: "Payment timed out", reason: "processing" };
    }

    const cancelled = await cancelPayment(paymentId);
    if (cancelled) {
      if (cancelled.reason === "payment_cancelled" && !html.includes('class="show f"')) {
        return { kind: "challenge", description: "3DS Challenge Required" };
      }
      return { kind: "failed", description: cancelled.description, reason: cancelled.reason };
    }
    return { kind: "failed", description: "Authentication failed", reason: "unknown" };
  };

  const pay = async (card: {
    number: string;
    cvv: string;
    month: number;
    year: number;
  }): Promise<PaymentOutcome> => {
    const email = `${randomId(10).toLowerCase()}@gmail.com`;
    const phone = `+91${Array.from({ length: 10 }, () => Math.floor(Math.random() * 10)).join("")}`;
    const name = randomId(Math.floor(4 + Math.random() * 5)).toLowerCase();

    const form = new URLSearchParams();
    form.set("key_id", deps.keyId);
    form.set("contact", phone);
    form.set("email", email);
    form.set("currency", deps.order.currency);
    form.set("option_currency", deps.order.currency);
    form.set("amount", String(deps.order.amount));
    form.set("order_id", orderId);
    form.set("user_risk_providers_token", riskToken(deps.fingerprint, deps.checkoutId));
    form.set("method", "card");
    form.set("card[number]", card.number);
    form.set("card[cvv]", card.cvv);
    form.set("card[name]", name);
    form.set("card[expiry_month]", String(card.month).padStart(2, "0"));
    form.set("card[expiry_year]", String(card.year));
    form.set("save", "0");
    if (deps.forex?.currencyRequestId) {
      form.set("currency_request_id", deps.forex.currencyRequestId);
      form.set("dcc_currency", deps.order.currency);
    }

    const url = new URL("https://api.razorpay.com/v1/standard_checkout/payments/create/ajax");
    url.searchParams.set("key_id", deps.keyId);
    url.searchParams.set("session_token", deps.sessionToken);
    url.searchParams.set("keyless_header", keylessHeader);

    let response: Response;
    try {
      response = await request(url.toString(), {
        method: "POST",
        headers: {
          ...headers,
          accept: "*/*",
          "content-type": "application/x-www-form-urlencoded",
          origin: "https://api.razorpay.com",
          referer: "https://api.razorpay.com/v1/checkout/public",
          "sec-fetch-dest": "empty",
          "sec-fetch-mode": "cors",
          "sec-fetch-site": "same-origin",
          "x-session-token": deps.sessionToken,
        },
        body: form.toString(),
      });
    } catch {
      return { kind: "failed", description: "Connection failed", reason: "connection_error" };
    }

    const text = await response.text();
    const embedded = text.match(/var data = (\{.*?\});/s)?.[1];
    let payload: Record<string, unknown>;
    try {
      payload = JSON.parse(embedded ?? text) as Record<string, unknown>;
    } catch {
      if (response.status === 403 || /403 Forbidden|Access Denied/i.test(text)) {
        return { kind: "failed", description: "Gateway blocked the request", reason: "blocked" };
      }
      const description = extractFailDescription(text);
      return {
        kind: "failed",
        description: description ?? "Invalid payment response",
        reason: description ? "server_error" : "invalid_response",
      };
    }

    const razorpayPaymentId = payload.razorpay_payment_id;
    if (typeof razorpayPaymentId === "string" && razorpayPaymentId) {
      return { kind: "success", paymentId: razorpayPaymentId };
    }

    const paymentId = payload.payment_id;
    const requestData = payload.request;
    const authUrl =
      requestData && typeof requestData === "object"
        ? (requestData as Record<string, unknown>).url
        : undefined;
    if (typeof paymentId === "string" && typeof authUrl === "string") {
      return { kind: "auth", paymentId, authUrl };
    }

    const error = payload.error;
    if (error && typeof error === "object") {
      const record = error as Record<string, unknown>;
      return {
        kind: "failed",
        description: typeof record.description === "string" ? record.description : "Payment Failed",
        reason: typeof record.reason === "string" ? record.reason : "unknown",
      };
    }
    return { kind: "failed", description: "Unexpected payment response", reason: "unexpected_response" };
  };

  return {
    fingerprint: deps.fingerprint,
    checkoutId: deps.checkoutId,
    sessionToken: deps.sessionToken,
    keyId: deps.keyId,
    order: deps.order,
    iin: deps.iin,
    forex: deps.forex,
    pay,
    completeAuth,
    cancelPayment,
  };
}

export async function fetchCheckoutSession(
  fetchImpl: typeof fetch,
  proxyUrl: string | undefined,
  fingerprint: Fingerprint,
): Promise<{ sessionToken: string }> {
  const request = createRequester(fetchImpl, proxyUrl);
  const url = new URL("https://api.razorpay.com/v1/checkout/public");
  url.searchParams.set("traffic_env", "production");
  url.searchParams.set("checkout_v2", "1");
  url.searchParams.set("new_session", "1");
  url.searchParams.set("rzp_device_id", fingerprint.deviceId);
  url.searchParams.set("unified_session_id", randomId());

  const response = await request(url.toString(), {
    headers: {
      ...baseHeaders(fingerprint),
      referer: "https://razorpay.me/",
      "sec-fetch-dest": "iframe",
      "sec-fetch-mode": "navigate",
      "sec-fetch-site": "cross-site",
      "upgrade-insecure-requests": "1",
    },
  });
  const html = await response.text();
  const sessionToken = html.match(/session_token\s*=\s*"([^"]+)"/)?.[1];
  if (!sessionToken) {
    throw new Error("CHECKOUT_NO_SESSION_TOKEN");
  }
  return { sessionToken };
}

export async function fetchIin(
  fetchImpl: typeof fetch,
  proxyUrl: string | undefined,
  fingerprint: Fingerprint,
  orderId: string,
  sessionToken: string,
  cardNumber: string,
): Promise<IinData> {
  const request = createRequester(fetchImpl, proxyUrl);
  const url = new URL("https://api.razorpay.com/v1/standard_checkout/payment/iin");
  url.searchParams.set("x_entity_id", orderId);
  url.searchParams.set("session_token", sessionToken);
  url.searchParams.set("iin", cardNumber.slice(0, 6));

  const response = await request(url.toString(), {
    headers: {
      ...baseHeaders(fingerprint),
      accept: "*/*",
      "content-type": "application/x-www-form-urlencoded",
      origin: "https://api.razorpay.com",
      referer: "https://api.razorpay.com/v1/checkout/public",
      "sec-fetch-dest": "empty",
      "sec-fetch-mode": "cors",
      "sec-fetch-site": "same-origin",
      "x-session-token": sessionToken,
    },
  });
  if (response.status !== 200) {
    throw new Error(`IIN_HTTP_${response.status}`);
  }
  const payload = (await response.json()) as Record<string, unknown>;
  if (payload.error) {
    throw new Error("IIN_BIN_NOT_RECOGNIZED");
  }
  return {
    network: typeof payload.network === "string" ? payload.network : undefined,
    type: typeof payload.type === "string" ? payload.type : undefined,
    country: typeof payload.country === "string" ? payload.country : undefined,
    international: typeof payload.international === "boolean" ? payload.international : undefined,
    dccBlacklisted: typeof payload.dcc_blacklisted === "boolean" ? payload.dcc_blacklisted : undefined,
  };
}

export async function fetchForex(
  fetchImpl: typeof fetch,
  proxyUrl: string | undefined,
  fingerprint: Fingerprint,
  order: RazorpayOrder,
  sessionToken: string,
  keyId: string,
  iin: IinData,
): Promise<ForexData | undefined> {
  if (!iin.country || iin.country === "IN") {
    return undefined;
  }
  const request = createRequester(fetchImpl, proxyUrl);
  const url = new URL("https://api.razorpay.com/payments_cross_border_live/v1/checkout/cb_flows");
  url.searchParams.set("x_entity_id", order.id);
  url.searchParams.set("key_id", keyId);

  const cardCountry = iin.country;
  const cardNetwork = iin.network ?? "Visa";
  const cardCurrency = countryCurrency[cardCountry] ?? "USD";

  try {
    const response = await request(url.toString(), {
      method: "POST",
      headers: {
        ...baseHeaders(fingerprint),
        accept: "*/*",
        "content-type": "application/json",
        origin: "https://api.razorpay.com",
        referer: "https://api.razorpay.com/v1/checkout/public",
        "sec-fetch-dest": "empty",
        "sec-fetch-mode": "cors",
        "sec-fetch-site": "same-origin",
        "x-session-token": sessionToken,
      },
      body: JSON.stringify({
        identifiers: {
          merchant: { country: "IN" },
          card: {
            country: cardCountry,
            dcc_blacklisted: iin.dccBlacklisted ?? false,
            network: cardNetwork,
            currency: cardCurrency,
          },
          method: "card",
          payment_currency: order.currency,
        },
        forex_charges: {
          amount: order.amount,
          currency: order.currency,
          filters: { method: "card" },
        },
      }),
    });
    if (response.status !== 200) {
      return undefined;
    }
    const payload = (await response.json()) as Record<string, unknown>;
    const charges = payload.forex_charges;
    const currencyRequestId =
      charges && typeof charges === "object"
        ? (charges as Record<string, unknown>).id
        : undefined;
    return typeof currencyRequestId === "string" ? { currencyRequestId } : undefined;
  } catch {
    return undefined;
  }
}

export function createClientFingerprint(): Fingerprint {
  return createFingerprint();
}

export function fingerprintCookie(fingerprint: Fingerprint): string {
  return userFingerprintCookie(fingerprint);
}
