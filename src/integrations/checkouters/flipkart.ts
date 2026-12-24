import { parseCookies, type CookieJar } from "@/integrations/checkouters/cookies";
import type { RawOutcome } from "@/models/checkouter";
import { randomUUID } from "node:crypto";

const WEB = "https://www.flipkart.com";
const ROME_API = "https://{}.rome.api.flipkart.com";
const PAY_HOST = "https://{}.payments.flipkart.com";
const UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/159.0.0.0 Safari/537.36";
const API_SERVERS: Readonly<Record<string, string>> = { CH: "1", HYD: "2" };

type Json = Record<string, unknown>;

function asRecord(value: unknown): Json {
  return value && typeof value === "object" && !Array.isArray(value) ? (value as Json) : {};
}

function asString(value: unknown): string {
  return typeof value === "string" ? value : "";
}

function claims(token: string): Json {
  const parts = token.split(".");
  if (parts.length < 2 || !parts[1]) return {};
  try {
    return asRecord(JSON.parse(Buffer.from(parts[1], "base64").toString("utf8")));
  } catch {
    return {};
  }
}

function findValue(node: unknown, key: string, depth = 0): unknown {
  if (depth > 12 || !node || typeof node !== "object") return undefined;
  if (Array.isArray(node)) {
    for (const item of node) {
      const found = findValue(item, key, depth + 1);
      if (found) return found;
    }
    return undefined;
  }
  const record = node as Json;
  if (record[key]) return record[key];
  for (const value of Object.values(record)) {
    const found = findValue(value, key, depth + 1);
    if (found) return found;
  }
  return undefined;
}

function reasonOf(data: unknown): string {
  const value = findValue(data, "errorMessage") ?? findValue(data, "ERROR_MESSAGE");
  if (typeof value === "string") return value;
  const record = asRecord(value);
  const nested = asRecord(record.message);
  return asString(nested.text) || asString(record.text) || "";
}

function mergeCookies(jar: CookieJar, headers: Headers): void {
  for (const raw of headers.getSetCookie?.() ?? []) {
    const pair = raw.split(";")[0] ?? "";
    const eq = pair.indexOf("=");
    if (eq <= 0) continue;
    const name = pair.slice(0, eq);
    const value = pair.slice(eq + 1);
    if (name.startsWith("bm_") || name.startsWith("_abck") || name.startsWith("ak_")) continue;
    if (!value || value === "deleted") jar.delete(name);
    else jar.set(name, value);
  }
}

function jarToHeader(jar: CookieJar): string {
  return [...jar.entries()].map(([name, value]) => `${name}=${value}`).join("; ");
}

function dataCentre(jar: CookieJar): string {
  const centre = asString(claims(jar.get("at") ?? "").z) || "CH";
  return API_SERVERS[centre] ?? "1";
}

// ---- Cookie login (save browser cookie) ----

const REQUIRED_COOKIES: readonly string[] = ["at", "rt", "T", "ULSN", "SN", "ud", "vh"];

export type TrimmedFlipkartCookie = {
  readonly cookie: string;
  readonly keys: readonly string[];
  readonly missing: readonly string[];
};

export function trimFlipkartCookie(raw: string): TrimmedFlipkartCookie {
  const jar = parseCookies(raw);
  const kept: string[] = [];
  for (const key of REQUIRED_COOKIES) {
    const value = jar.get(key);
    if (value !== undefined && value !== "") kept.push(`${key}=${value}`);
  }
  const present = new Set(kept.map((entry) => entry.slice(0, entry.indexOf("="))));
  const missing = REQUIRED_COOKIES.filter((key) => !present.has(key));
  return { cookie: kept.join("; "), keys: [...present], missing };
}

export function hasMinimumFlipkartCookie(raw: string): boolean {
  const trimmed = trimFlipkartCookie(raw);
  return trimmed.keys.includes("at") && trimmed.keys.includes("T");
}

export type FlipkartVerifyResult = {
  readonly ok: boolean;
  readonly message: string;
  readonly loggedIn: boolean;
  readonly cookie: string;
};

async function refreshJar(cookie: string): Promise<{ jar: CookieJar; ok: boolean }> {
  const jar = parseCookies(cookie);
  try {
    const response = await fetch(`${WEB}/`, {
      headers: { "user-agent": UA, accept: "text/html,*/*", cookie: jarToHeader(jar) },
      redirect: "manual",
    });
    mergeCookies(jar, response.headers);
    return { jar, ok: response.status === 200 };
  } catch {
    return { jar, ok: false };
  }
}

export async function verifyFlipkartCookie(cookie: string): Promise<FlipkartVerifyResult> {
  const jar = parseCookies(cookie);
  let at = jar.get("at") ?? "";
  if (!at) {
    return {
      ok: false,
      message: "Cookie is missing Flipkart login cookies (at). Paste the full Cookie header while logged in.",
      loggedIn: false,
      cookie: "",
    };
  }
  let access = claims(at);
  const expired = typeof access.exp === "number" && access.exp * 1000 <= Date.now();
  if (asString(access.vs) !== "LI" || expired) {
    const refreshed = await refreshJar(jarToHeader(jar));
    const newAt = refreshed.jar.get("at") ?? "";
    if (newAt) {
      at = newAt;
      access = claims(newAt);
    }
    if (asString(access.vs) !== "LI") {
      return {
        ok: false,
        message: "Flipkart cookie is not logged in (log in on flipkart.com and copy the cookie again).",
        loggedIn: false,
        cookie: "",
      };
    }
    if (typeof access.exp === "number" && access.exp * 1000 <= Date.now()) {
      return {
        ok: false,
        message: "Flipkart access token expired. Copy a fresh cookie after logging in again.",
        loggedIn: false,
        cookie: "",
      };
    }
    return { ok: true, message: "Flipkart session is valid.", loggedIn: true, cookie: jarToHeader(refreshed.jar) };
  }
  return { ok: true, message: "Flipkart session is valid.", loggedIn: true, cookie: jarToHeader(jar) };
}

// Returns a refreshed cookie string (access token renewed via the homepage).
export async function refreshFlipkartCookie(cookie: string): Promise<string> {
  const jar = parseCookies(cookie);
  const at = jar.get("at") ?? "";
  const access = claims(at);
  const exp = typeof access.exp === "number" ? access.exp : 0;
  if (at && exp * 1000 > Date.now() + 120_000) {
    return jarToHeader(jar);
  }
  const refreshed = await refreshJar(cookie);
  return jarToHeader(refreshed.jar);
}

// ---- Session client ----

export class FlipkartSession {
  readonly jar: CookieJar;

  constructor(cookie: string) {
    this.jar = parseCookies(cookie);
  }

  cookieHeader(): string {
    return jarToHeader(this.jar);
  }

  dc(): string {
    return dataCentre(this.jar);
  }

  async json(url: string, init: RequestInit = {}, extra: Record<string, string> = {}): Promise<{ status: number; json: Json; text: string; headers: Headers }> {
    const response = await fetch(url, {
      ...init,
      headers: {
        "user-agent": UA,
        "content-type": "application/json",
        "x-user-agent": `${UA} FKUA/website/42/website/Desktop`,
        "x-marketplace-context": "FLIPKART",
        flipkart_secure: "true",
        origin: WEB,
        referer: `${WEB}/`,
        cookie: this.cookieHeader(),
        ...extra,
        ...((init.headers as Record<string, string> | undefined) ?? {}),
      },
    });
    mergeCookies(this.jar, response.headers);
    const text = await response.text();
    let json: Json = {};
    try {
      json = asRecord(JSON.parse(text));
    } catch {
      json = {};
    }
    return { status: response.status, json, text, headers: response.headers };
  }
}

// ---- OTP login ----

const pendingOtp = new Map<string, { readonly jar: CookieJar; readonly mobile: string; readonly requestId: string }>();

function loginContext(type: string, mobile: string, screenName: string): Json {
  return {
    type,
    loginIdPrefix: "+91",
    loginId: mobile,
    clientQueryParamMap: { ret: "/" },
    loginType: "MOBILE",
    verificationType: "OTP",
    screenName,
    sourceContext: "DEFAULT",
  };
}

async function loginCall(
  jar: CookieJar,
  context: Json,
): Promise<{ status: number; json: Json; text: string }> {
  const dc = dataCentre(jar);
  const response = await fetch(ROME_API.replace("{}", dc) + "/1/action/view", {
    method: "POST",
    headers: {
      "user-agent": UA,
      "content-type": "application/json",
      "x-user-agent": `${UA} FKUA/msite/0.0.4/msite/Mobile`,
      cookie: jarToHeader(jar),
    },
    body: JSON.stringify({ actionRequestContext: context }),
  });
  mergeCookies(jar, response.headers);
  const text = await response.text();
  let json: Json = {};
  try {
    json = asRecord(JSON.parse(text));
  } catch {
    json = {};
  }
  return { status: response.status, json, text };
}

export type FlipkartOtpStartResult = {
  readonly ok: boolean;
  readonly message: string;
};

export async function requestFlipkartOtp(telegramId: string, mobile: string): Promise<FlipkartOtpStartResult> {
  const jar: CookieJar = new Map();
  const home = await fetch(`${WEB}/`, {
    headers: { "user-agent": UA, accept: "text/html,*/*" },
    redirect: "manual",
  });
  mergeCookies(jar, home.headers);
  if (home.status !== 200) {
    return { ok: false, message: `Flipkart returned HTTP ${home.status}. Wait a bit and try again.` };
  }
  const result = await loginCall(jar, {
    ...loginContext("LOGIN_IDENTITY_VERIFY", mobile, "LOGIN_V4_MOBILE"),
    triggerSna: false,
  });
  const requestId = asString(findValue(result.json, "otpRequestId")) || asString(findValue(result.json, "requestId"));
  if (!requestId) {
    return { ok: false, message: `No OTP was started: ${reasonOf(result.json) || "unknown reason"}` };
  }
  pendingOtp.set(telegramId, { jar, mobile, requestId });
  return { ok: true, message: "OTP sent" };
}

export type FlipkartOtpVerifyResult = {
  readonly ok: boolean;
  readonly message: string;
  readonly cookie: string;
  readonly mobile: string;
};

export async function verifyFlipkartOtp(telegramId: string, otp: string): Promise<FlipkartOtpVerifyResult> {
  const pending = pendingOtp.get(telegramId);
  if (!pending) {
    return { ok: false, message: "No pending Flipkart login. Run the login command first.", cookie: "", mobile: "" };
  }
  const result = await loginCall(pending.jar, {
    ...loginContext("LOGIN", pending.mobile, "LOGIN_V4_OTP"),
    churned: false,
    otp,
    otpRequestId: pending.requestId,
  });
  const at = pending.jar.get("at") ?? "";
  const access = claims(at);
  if (asString(access.vs) !== "LI") {
    return { ok: false, message: `Login failed: ${reasonOf(result.json) || "invalid OTP"}`, cookie: "", mobile: pending.mobile };
  }
  pendingOtp.delete(telegramId);
  return { ok: true, message: "Login successful", cookie: jarToHeader(pending.jar), mobile: pending.mobile };
}

// ---- Checkout / payment ----

type FlipkartInput = {
  readonly card: { readonly number: string; readonly month: number; readonly year: number; readonly cvv: string };
  readonly productUrl?: string;
  readonly cookie: string;
  readonly proxyUrl?: string;
  readonly fetch: typeof fetch;
};

function parseProductUrl(raw: string): { readonly pid: string; readonly lid: string } {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new Error("Invalid Flipkart product URL.");
  }
  const pid = url.searchParams.get("pid") ?? "";
  const lid = url.searchParams.get("lid") ?? "";
  if (!pid || !lid) {
    throw new Error("Use a full Flipkart product link that contains pid= and lid=.");
  }
  if (url.hostname !== "www.flipkart.com" && url.hostname !== "flipkart.com") {
    throw new Error("Use a full Flipkart product link.");
  }
  return { pid, lid };
}

function failureMessage(json: Json): string {
  const detail = asRecord(json.failureStatusDetail);
  const message = asString(detail.message) || asString(json.errorMessage) || asString(json.serverErrorMessage);
  const code = asString(detail.failureCode);
  if (message) return message;
  if (code) return code.replace(/_/g, " ").toLowerCase();
  const messages = json.messages;
  if (Array.isArray(messages)) {
    for (const entry of messages) {
      const record = asRecord(entry);
      const text = asString(record.message);
      if (text) return text;
    }
  }
  return "";
}

function declineLabel(message: string): string {
  const lower = message.toLowerCase();
  if (lower.includes("insufficient")) return "Insufficient Funds";
  if (lower.includes("incorrect cvv") || lower.includes("invalid cvv")) return "Incorrect CVV";
  if (lower.includes("expired")) return "Expired Card";
  if (lower.includes("not supported")) return "Card Not Supported";
  if (lower.includes("declined") || lower.includes("refused") || lower.includes("denied")) return "Card Declined";
  return message || "Payment declined";
}

function twoDigitYear(year: number): string {
  const text = String(year);
  return text.length === 4 ? text.slice(2) : text;
}

async function paymentHost(session: FlipkartSession): Promise<string> {
  const dc = session.dc();
  return PAY_HOST.replace("{}", dc) + "/fkpay";
}

export async function flipkartCheckout(input: FlipkartInput): Promise<RawOutcome> {
  const cookie = input.cookie.trim();
  if (!cookie) {
    return { status: "error", message: "Flipkart session not saved. Save a session first." };
  }
  if (!input.productUrl) {
    return { status: "error", message: "Missing Flipkart product URL." };
  }
  const verify = await verifyFlipkartCookie(cookie);
  if (!verify.ok) {
    return { status: "error", message: verify.message };
  }
  let target: { pid: string; lid: string };
  try {
    target = parseProductUrl(input.productUrl);
  } catch (error) {
    return { status: "error", message: error instanceof Error ? error.message : "Invalid product URL" };
  }

  const session = new FlipkartSession(verify.cookie || cookie);
  const dcHost = ROME_API.replace("{}", session.dc());

  // 1. Checkout summary
  const checkout = await session.json(`${dcHost}/api/5/checkout?infoLevel=order_summary`, {
    method: "POST",
    body: JSON.stringify({
      checkoutType: "PHYSICAL",
      cartRequest: {
        pageType: "ProductPage",
        cartContext: {
          [target.lid]: {
            productId: target.pid,
            quantity: 1,
            cashifyDiscountApplied: false,
            vulcanDiscountApplied: false,
            payWithEMISelected: false,
            selectedActions: [],
            bottomSheetDisabled: false,
            loanAvailable: false,
            multiInsuranceOrRTOAvailable: false,
          },
        },
      },
    }),
  });
  if (checkout.status !== 200) {
    return { status: "failed", message: failureMessage(checkout.json) || `Checkout failed (HTTP ${checkout.status})` };
  }
  const checkoutResp = asRecord(checkout.json.RESPONSE);
  const summary = asRecord(checkoutResp.orderSummary);
  const total = asRecord(summary.checkoutSummary).grandTotal;
  if (!total) {
    return { status: "failed", message: failureMessage(checkout.json) || "Flipkart did not return a total." };
  }
  const addressData = asRecord(checkoutResp.addressData);
  const billed = (() => {
    const list = Array.isArray(addressData.billingAddressInfos) ? (addressData.billingAddressInfos as unknown[]) : [];
    const selectedId = asString(addressData.selectedAddressId);
    const chosen = list.map(asRecord).find((entry) => asString(entry.id) === selectedId) ?? asRecord(list[0]);
    return chosen;
  })();

  // 2. Payment token
  const tokenResult = await session.json(`${dcHost}/api/3/checkout/paymentToken`, { method: "GET" });
  const payToken =
    asString(asRecord(asRecord(tokenResult.json.RESPONSE).getPaymentToken).token);
  if (!payToken) {
    return { status: "failed", message: failureMessage(tokenResult.json) || "No payment token issued." };
  }

  const payHeaders: Record<string, string> = {
    accept: "*/*",
    "content-type": "application/json",
    "user-agent": UA,
    "x-user-agent": `${UA} FKUA/website/42/website/Desktop`,
    origin: WEB,
    referer: `${WEB}/`,
    "device-details": '{"channel":"web","platform":"web","appVersion":0,"deviceOs":"web"}',
    "x-device-details": '{"channel":"web","platform":"web","appVersion":0,"deviceOs":"web"}',
    "x-device-source": "web",
    "x-payment-revamp": "m1",
    "user-language": "en",
    "x-user-language": "en",
    "x-session-id": `PUIC-${randomUUID().replace(/-/g, "")}`,
    "x-trace-id": randomUUID(),
    "x-client-trace-id": randomUUID(),
    token: payToken,
    cookie: session.cookieHeader(),
  };

  const pay = await paymentHost(session);
  const cardNumber = input.card.number.replace(/\D/g, "");

  // 3. Verify instrument
  const verifyRes = await fetch(`${pay}/v5/payments/instrument/CREDIT/verify`, {
    method: "POST",
    headers: payHeaders,
    body: JSON.stringify({
      token: payToken,
      paymentInstrument: "CREDIT",
      instrumentDetails: { instrumentType: "NEW_CARD", cardNumber },
    }),
  });
  const verifyText = await verifyRes.text();
  let verifyJson: Json = {};
  try {
    verifyJson = asRecord(JSON.parse(verifyText));
  } catch {
    verifyJson = {};
  }
  if (verifyJson.responseStatus !== "SUCCESS") {
    return { status: "failed", message: declineLabel(failureMessage(verifyJson) || "Card verification failed") };
  }

  // 4. Pay with details
  const payRes = await fetch(`${pay}/api/v3/payments/paywithdetails?instrument=CREDIT`, {
    method: "POST",
    headers: payHeaders,
    body: JSON.stringify({
      payment_instrument: "CREDIT",
      token: payToken,
      biometric_auth_enabled: false,
      card_tokenisation_consent: true,
      card_number: cardNumber,
      expiry_month: String(input.card.month).padStart(2, "0"),
      expiry_year: twoDigitYear(input.card.year),
      cvv: input.card.cvv,
      billing_address: asString(billed.addressLine1) || asString(billed.addressLine) || "10 Downing Street",
      billing_city: asString(billed.city) || "London",
      billing_pincode: asString(billed.pincode) || "SW1A 2AA",
      billing_state: asString(billed.state) || "London",
      billing_country: asString(billed.country) || "IND",
      user_selected_adjustment_ids: [],
      device_information: {
        colorDepth: 24,
        javaEnabled: false,
        javaScriptEnabled: true,
        language: "en-US",
        screenHeight: 864,
        screenWidth: 1536,
        timeDifference: -330,
      },
      device_capabilities: {
        read_sms: false,
        phonepe_sdk: false,
        juspay_sdk: false,
        nda_enabled: false,
        upi_enabled: false,
      },
      is_diff_shown_to_user: false,
    }),
  });
  const payText = await payRes.text();
  let payJson: Json = {};
  try {
    payJson = asRecord(JSON.parse(payText));
  } catch {
    payJson = {};
  }

  const status = asString(payJson.response_status).toUpperCase();
  const type = asString(payJson.response_type).toUpperCase();
  if (status === "SUCCESS" && type === "AUTH_REDIRECTION") {
    return { status: "requires_action", message: "3DS authentication required" };
  }
  if (status === "SUCCESS") {
    return { status: "succeeded", message: "Payment successful" };
  }
  const message = failureMessage(payJson) || failureMessage(verifyJson);
  if (message) {
    return { status: "failed", message: declineLabel(message) };
  }
  return { status: "failed", message: "Payment declined" };
}