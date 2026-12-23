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

type CookieJar = Map<string, string>;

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