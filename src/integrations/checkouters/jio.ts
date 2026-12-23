import { proxiedFetch, userAgent } from "@/integrations/checkouters/common";
import type { RawOutcome } from "@/models/checkouter";

const JIO_BASE = "https://www.jio.com";
const REDIRECT_PATH = "/api/jio-common-servlet/jiocommon/redirect";
const DEFAULT_NUMBER = "9365047757";
const DEFAULT_AMOUNT = "349";

type JsonRecord = Record<string, unknown>;

function asRecord(value: unknown): JsonRecord {
  return value && typeof value === "object" && !Array.isArray(value) ? (value as JsonRecord) : {};
}

type CookieJar = Map<string, string>;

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

class JioSession {
  private readonly jar: CookieJar = new Map();

  constructor(
    private readonly fetchImpl: typeof fetch,
    private readonly proxyUrl: string | undefined,
  ) {}

  private headers(extra: JsonRecord = {}): Record<string, string> {
    return {
      "User-Agent": userAgent,
      "Accept-Language": "en-US,en;q=0.9",
      ...(this.jar.size > 0 ? { Cookie: cookieHeader(this.jar) } : {}),
      ...(extra as Record<string, string>),
    };
  }

  async request(url: string, init: RequestInit = {}): Promise<Response> {
    const response = await proxiedFetch(this.fetchImpl, this.proxyUrl, url, {
      ...init,
      redirect: init.redirect ?? "manual",
      headers: this.headers((init.headers as JsonRecord) ?? {}),
      signal: init.signal ?? AbortSignal.timeout(30000),
    });
    mergeCookies(this.jar, response.headers);
    return response;
  }
}

type CardFields = {
  readonly number: string;
  readonly month: number;
  readonly year: number;
  readonly cvv: string;
};

type JioInput = {
  readonly card: CardFields;
  readonly proxyUrl?: string;
  readonly fetch: typeof fetch;
  readonly pno?: string;
  readonly amount?: string;
};

function findPlanKey(node: unknown, amount: string, depth = 0): string | undefined {
  if (depth > 14 || !node || typeof node !== "object") return undefined;
  if (Array.isArray(node)) {
    for (const item of node) {
      const found = findPlanKey(item, amount, depth + 1);
      if (found) return found;
    }
    return undefined;
  }
  const record = node as JsonRecord;
  const price = record.price ?? record.amount ?? record.planAmount ?? record.mrp;
  const key = record.planKey ?? record.planId ?? record.key ?? record.id;
  if (price !== undefined && price !== null && key) {
    const rawValue =
      price && typeof price === "object"
        ? asRecord(price).value ?? asRecord(price).amount ?? asRecord(price).mrp
        : price;
    const flat = String(rawValue ?? "").replace("₹", "").replace(",", "").trim();
    if (flat === amount || flat === `${amount}.0` || flat === `${amount}.00`) {
      return String(key);
    }
  }
  for (const value of Object.values(record)) {
    const found = findPlanKey(value, amount, depth + 1);
    if (found) return found;
  }
  return undefined;
}

function extractFields(html: string): JsonRecord {
  const out: JsonRecord = {};
  const pattern = /name=['"]([^'"]+)['"]\s+value=['"]([^'"]*)['"]/gi;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(html)) !== null) {
    out[match[1] as string] = (match[2] as string).replace(/&amp;/g, "&");
  }
  return out;
}

function extractFormAction(html: string): string | undefined {
  return html.match(/action=['"]([^'"]+)['"]/i)?.[1];
}

function cardTypeFor(number: string): { cardType: string; cardTypeText: string; customerCardTypeValue: string } {
  const clean = number.replace(/\D/g, "");
  if (/^4/.test(clean)) return { cardType: "VISA_CARD", cardTypeText: "Visa", customerCardTypeValue: "VISA" };
  if (/^3[47]/.test(clean)) return { cardType: "AMEX_CARD", cardTypeText: "Amex", customerCardTypeValue: "AMEX" };
  if (/^5[1-5]/.test(clean) || /^2(2[2-9]|[3-6]|7[01])/.test(clean)) {
    return { cardType: "MASTERCARD_CARD", cardTypeText: "Mastercard", customerCardTypeValue: "MASTERCARD" };
  }
  if (/^3(?:0[0-5]|[68])/.test(clean)) {
    return { cardType: "DINERS_CARD", cardTypeText: "Diners", customerCardTypeValue: "DINERS" };
  }
  if (/^6/.test(clean)) return { cardType: "RUPAY", cardTypeText: "RuPay", customerCardTypeValue: "RUPAY" };
  return { cardType: "VISA_CARD", cardTypeText: "Visa", customerCardTypeValue: "VISA" };
}

const failurePattern =
  /declined|transaction is declined|blocked user|payment failed|recharge failed|invalid card|insufficient|not enough balance|do not honor|do not honour|expired|invalid cvv|incorrect cvv|try again|not processed|rejected/i;
const successPattern =
  /recharge\s+successful|recharge\s+success|transaction\s+successful|recharge\s+completed|successfully\s+recharged|payment\s+successful/i;
const threeDsPattern =
  /challenge|3d secure|3ds|otp|authentication|enter otp|verify/i;

function classifyText(text: string): RawOutcome | undefined {
  const normalized = text.replace(/\s+/g, " ");
  if (successPattern.test(normalized)) {
    return { status: "succeeded", message: "Recharge successful." };
  }
  if (failurePattern.test(normalized)) {
    const lower = normalized.toLowerCase();
    if (lower.includes("insufficient") || lower.includes("enough balance")) {
      return { status: "succeeded", message: "Your card does not have enough balance" };
    }
    return { status: "failed", message: "Payment declined." };
  }
  if (threeDsPattern.test(normalized)) {
    return { status: "requires_action", message: "3DS required" };
  }
  return undefined;
}

async function runServerChain(
  session: JioSession,
  number: string,
  amount: string,
): Promise<{ planKey: string; redirectBody: string }> {
  const plansReferer = `${JIO_BASE}/selfcare/recharge/mobility/plans/?serviceId=${number}&serviceType=mobility&next=PREPAID&billingType=PREPAID`;

  await (await session.request(`${JIO_BASE}/selfcare/recharge/mobility/`, { headers: { Accept: "text/html,*/*", Origin: JIO_BASE } })).text();

  const lookupResponse = await session.request(
    `${JIO_BASE}/api/jio-recharge-service/recharge/mobility/number/${number}`,
    { headers: { Accept: "application/json", Referer: `${JIO_BASE}/selfcare/recharge/mobility/`, Origin: JIO_BASE } },
  );
  const lookupText = await lookupResponse.text();
  if (lookupResponse.status === 400) {
    let message = "Number rejected";
    let code = "BAD_NUMBER";
    try {
      const lookup = asRecord(JSON.parse(lookupText));
      const rawMessage = String(lookup.errorMessage ?? "").trim();
      message = rawMessage || message;
      if (rawMessage.toUpperCase().includes("NOT_SUBSCRIBED")) {
        code = "NOT_SUBSCRIBED_USER";
        message = `${number} is not a Jio prepaid number`;
      }
    } catch {
      void 0;
    }
    throw new Error(`${code}: ${message}`);
  }
  if (lookupResponse.status !== 200) {
    throw new Error(`Number lookup failed (HTTP ${lookupResponse.status})`);
  }

  const plansResponse = await session.request(
    `${JIO_BASE}/api/jio-recharge-service/recharge/plans/serviceId/${number}`,
    { headers: { Accept: "application/json", Referer: plansReferer, Origin: JIO_BASE } },
  );
  const plansJson = (await plansResponse.json().catch(() => undefined)) as unknown;
  if (plansResponse.status !== 200 || plansJson === undefined) {
    throw new Error(`Plans lookup failed (HTTP ${plansResponse.status})`);
  }
  const planKey = findPlanKey(plansJson, amount);
  if (!planKey) {
    throw new Error(`No Rs.${amount} plan available for this number`);
  }

  const buyResponse = await session.request(`${JIO_BASE}/api/jio-recharge-service/recharge/buy`, {
    method: "POST",
    headers: {
      Accept: "application/json, text/plain, */*",
      "Content-Type": "application/json",
      Referer: plansReferer,
      Origin: JIO_BASE,
    },
    body: JSON.stringify({ planKey, selectedService: number }),
  });
  if (buyResponse.status !== 200) {
    throw new Error(`Buy step failed (HTTP ${buyResponse.status})`);
  }

  const payResponse = await session.request(`${JIO_BASE}/api/jio-recharge-service/recharge/pay`, {
    method: "POST",
    headers: {
      Accept: "application/json, text/plain, */*",
      "Content-Type": "application/json",
      Referer: plansReferer,
      Origin: JIO_BASE,
    },
    body: JSON.stringify({
      addonPlanKeys: [],
      flexiTopupFlow: false,
      servicePlanList: [{ planKey, quantity: 1, serviceId: number }],
    }),
  });
  if (payResponse.status !== 200) {
    throw new Error(`Pay step failed (HTTP ${payResponse.status})`);
  }

  const redirectResponse = await session.request(`${JIO_BASE}${REDIRECT_PATH}`, {
    headers: { Accept: "text/html,application/xhtml+xml,*/*", Referer: plansReferer, Origin: JIO_BASE },
  });
  const redirectBody = await redirectResponse.text();
  if (redirectResponse.status !== 200) {
    throw new Error(`Redirect step failed (HTTP ${redirectResponse.status})`);
  }
  if (!extractFormAction(redirectBody)) {
    throw new Error("Redirect produced no payment form");
  }
  return { planKey, redirectBody };
}

export async function jioCheckout(input: JioInput): Promise<RawOutcome> {
  const number = (input.pno ?? "").trim() || DEFAULT_NUMBER;
  const amount = (input.amount ?? "").trim() || DEFAULT_AMOUNT;
  const card = input.card;
  const cleanNumber = card.number.replace(/\D/g, "");
  const expiryMonth = String(card.month).padStart(2, "0");
  const expiryYear =
    String(card.year).length === 2 ? `20${card.year}` : String(card.year);

  const session = new JioSession(input.fetch, input.proxyUrl);

  let redirectBody: string;
  try {
    ({ redirectBody } = await runServerChain(session, number, amount));
  } catch (error) {
    const message = error instanceof Error ? error.message : "Recharge chain failed";
    return { status: "error", message };
  }

  const redirectFields = extractFields(redirectBody);
  const paymentOptions = await session.request("https://pay.jio.com/jiopg/v1/payment-options", {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
      Accept: "text/html,application/xhtml+xml,*/*",
      Referer: "https://www.jio.com/",
      Origin: "https://pay.jio.com",
    },
    body: new URLSearchParams(redirectFields as Record<string, string>).toString(),
  });
  const paymentLocation = paymentOptions.headers.get("location");
  if (!paymentLocation) {
    return { status: "failed", message: `Payment options failed (HTTP ${paymentOptions.status})` };
  }

  await session.request(paymentLocation, {
    headers: { Accept: "text/html,*/*", Referer: "https://pay.jio.com/" },
  });

  const authorizeResponse = await session.request("https://pay.jio.com/jiopg/v1/authorize-card-operation", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json",
      "x-requested-with": "XMLHttpRequest",
      Origin: "https://pay.jio.com",
      Referer: paymentLocation,
    },
    body: JSON.stringify({
      paymentMode: "CCDC",
      cardPrefix: cleanNumber.slice(0, 6),
      isEMISelected: false,
      viewOffer: false,
    }),
  });
  const authorizeJson = asRecord(await authorizeResponse.json().catch(() => ({})));
  const authorize = asRecord(authorizeJson.data ?? authorizeJson);
  const invokeUrl = authorize.invokeUrl;
  const token = authorize.token;
  if (typeof invokeUrl !== "string" || !invokeUrl || typeof token !== "string" || !token) {
    return { status: "error", message: "Card payment could not be initialized" };
  }

  const typeInfo = cardTypeFor(cleanNumber);
  const browserDetails = {
    browserHeader: "application/json",
    browserJavaEnabled: false,
    browserJavascriptEnabled: true,
    browserLanguage: "en-US",
    browserColorDepth: 24,
    browserScreenHeight: 800,
    browserScreenWidth: 1280,
    browserTz: -330,
    browserUserAgent: userAgent,
  };
  const savedCardsParams = {
    cvvNumber: card.cvv,
    cashBackApplied: "N",
    isTrxnStatusCheckEnable: "N",
    seqId: "",
    ccRoutePg: "",
    customerCardTypeValue: typeInfo.customerCardTypeValue,
    paymentMode: "CCDC",
    offerAppliedByCust: false,
    viewOffer: false,
    offerCode: "",
    cardNumber: cleanNumber,
    expiryMonth,
    expiryYear,
    cvv: card.cvv,
    cardHolderName: "Test Holder",
    cardType: typeInfo.cardType,
    cardTypeText: typeInfo.cardTypeText,
    userCardSaveConsent: false,
    browserDetails,
  };

  const invokeResponse = await session.request(invokeUrl, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json",
      "x-token": token,
      "x-requested-with": "XMLHttpRequest",
      Origin: "https://pay.jio.com",
      Referer: paymentLocation,
    },
    body: JSON.stringify(savedCardsParams),
  });
  const invokeJson = asRecord(await invokeResponse.json().catch(() => ({})));

  if (invokeJson.paymentStatus === "SUCCESS" || invokeJson.redirectUrl) {
    return { status: "succeeded", message: String(invokeJson.message ?? "Payment accepted") };
  }
  if (invokeJson.otpFlowEnable) {
    return { status: "requires_action", message: "3DS / OTP required by bank" };
  }

  const htmlForm = typeof invokeJson.htmlForm === "string" ? invokeJson.htmlForm : "";
  if (!htmlForm) {
    const message = String(invokeJson.message ?? "").trim();
    return { status: "declined", message: message || "Payment was declined" };
  }

  const acsAction = extractFormAction(htmlForm);
  if (!acsAction) {
    return { status: "declined", message: "Payment was declined" };
  }
  const acsFields = extractFields(htmlForm);
  const acsResponse = await session.request(acsAction, {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
      Accept: "text/html,application/xhtml+xml,*/*",
      Origin: "https://pay.jio.com",
      Referer: paymentLocation,
    },
    body: new URLSearchParams(acsFields as Record<string, string>).toString(),
  });

  const acsLocation = acsResponse.headers.get("location");
  if (acsLocation && acsLocation.startsWith("/error")) {
    const parsed = new URL(acsLocation, "https://pay.easebuzz.in");
    const errorMessage = parsed.searchParams.get("error") ?? "Payment declined";
    return { status: "failed", message: errorMessage };
  }
  if (acsLocation) {
    return { status: "declined", message: `Redirected: ${acsLocation.slice(0, 120)}` };
  }

  const acsBody = await acsResponse.text();
  const verdict = classifyText(acsBody);
  if (verdict) return verdict;

  if (acsBody.includes("payglocal.com/gl/payflow-ui") || acsBody.includes("Redirecting you to bank")) {
    return { status: "requires_action", message: "3DS authentication required" };
  }
  return { status: "declined", message: "Payment was declined" };
}