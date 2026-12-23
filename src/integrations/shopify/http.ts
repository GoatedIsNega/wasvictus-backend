import { Impit } from "impit";

export type CookieJar = Map<string, Map<string, string>>;

export type HttpResponse = {
  readonly status: number;
  readonly headers: Headers;
  readonly url: string;
  text(): Promise<string>;
  json(): Promise<unknown>;
};

function hostOf(url: string): string {
  try {
    return new URL(url).hostname;
  } catch {
    return "";
  }
}

export function mergeCookies(jar: CookieJar, url: string, headers: Headers): void {
  const host = hostOf(url);
  if (!host) return;
  let store = jar.get(host);
  if (!store) {
    store = new Map<string, string>();
    jar.set(host, store);
  }
  const values = headers.getSetCookie ? headers.getSetCookie() : [];
  for (const value of values) {
    const pair = value.split(";")[0]?.trim();
    if (!pair) continue;
    const eq = pair.indexOf("=");
    if (eq <= 0) continue;
    const name = pair.slice(0, eq);
    const cookieValue = pair.slice(eq + 1);
    if (!cookieValue || cookieValue === "deleted") {
      store.delete(name);
      continue;
    }
    store.set(name, cookieValue);
  }
}

export function cookieHeader(jar: CookieJar, url: string): string {
  const host = hostOf(url);
  if (!host) return "";
  const parts: string[] = [];
  for (const [cookieHost, store] of jar) {
    if (
      host !== cookieHost &&
      !host.endsWith(`.${cookieHost}`) &&
      !cookieHost.endsWith(`.${host}`)
    ) {
      continue;
    }
    for (const [name, value] of store) parts.push(`${name}=${value}`);
  }
  return parts.join("; ");
}

const browserProfiles: readonly string[] = [
  "chrome151",
  "chrome155",
  "chrome142",
  "chrome136",
  "chrome131",
  "chrome",
];

function pickBrowser(): string {
  return browserProfiles[Math.floor(Math.random() * browserProfiles.length)] as string;
}

export type ShopifySession = {
  readonly base: string;
  readonly host: string;
  readonly jar: CookieJar;
  readonly browser: string;
  readonly request: (url: string, init?: RequestInit) => Promise<HttpResponse>;
};

export function createShopifySession(
  site: string,
  proxyUrl: string | undefined,
): ShopifySession {
  let base = site.trim();
  if (!base.startsWith("http://") && !base.startsWith("https://")) {
    base = `https://${base}`;
  }
  if (base.startsWith("http://")) {
    base = `https://${base.slice(7)}`;
  }
  base = base.replace(/\/+$/, "");
  const host = new URL(base).host;

  const jar: CookieJar = new Map();
  const browser = pickBrowser();
  const client = new Impit({
    browser: browser as "chrome",
    proxyUrl,
    timeout: 25_000,
    ignoreTlsErrors: true,
  });

  const request = async (url: string, init: RequestInit = {}): Promise<HttpResponse> => {
    const maxHops = 10;
    let currentUrl = url;
    let currentInit: RequestInit = { ...init };

    for (let hop = 0; hop <= maxHops; hop += 1) {
      const cookie = cookieHeader(jar, currentUrl);
      const headers = new Headers(currentInit.headers);
      if (cookie) headers.set("cookie", cookie);
      const body =
        currentInit.body instanceof URLSearchParams
          ? currentInit.body.toString()
          : (currentInit.body as string | undefined);

      const response = await client.fetch(currentUrl, {
        method: (currentInit.method ?? "GET") as "GET" | "POST",
        headers,
        body,
        redirect: "manual",
      });
      mergeCookies(jar, currentUrl, response.headers);

      const location = response.headers.get("location");
      const isRedirect = response.status >= 300 && response.status < 400 && Boolean(location);
      if (!isRedirect) {
        return response;
      }

      const method = (currentInit.method ?? "GET").toUpperCase();
      const dropBody =
        method === "POST" &&
        (response.status === 301 || response.status === 302 || response.status === 303);
      if (dropBody) currentInit = { ...currentInit, method: "GET", body: undefined };
      currentUrl = new URL(location as string, currentUrl).toString();
    }

    throw new Error("Too many redirects");
  };

  return { base, host, jar, browser, request };
}

export function buildDocumentHeaders(extra: Record<string, string> = {}): Record<string, string> {
  return {
    accept:
      "text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,image/apng,*/*;q=0.8,application/signed-exchange;v=b3;q=0.7",
    "accept-language": "en-US,en;q=0.9",
    priority: "u=0, i",
    "sec-fetch-dest": "document",
    "sec-fetch-mode": "navigate",
    "sec-fetch-site": "none",
    "sec-fetch-user": "?1",
    "upgrade-insecure-requests": "1",
    ...extra,
  };
}

export function buildXhrHeaders(origin: string, extra: Record<string, string> = {}): Record<string, string> {
  return {
    accept: "application/json",
    "accept-language": "en-US,en;q=0.9",
    "content-type": "application/json",
    origin,
    priority: "u=1, i",
    referer: `${origin}/`,
    "sec-fetch-dest": "empty",
    "sec-fetch-mode": "cors",
    "sec-fetch-site": "same-origin",
    ...extra,
  };
}

export function buildProbeHeaders(extra: Record<string, string> = {}): Record<string, string> {
  return {
    accept: "*/*",
    "accept-language": "en-US,en;q=0.9",
    priority: "u=1, i",
    ...extra,
  };
}

export function buildScriptHeaders(origin: string): Record<string, string> {
  return {
    accept: "*/*",
    "accept-language": "en-US,en;q=0.9",
    priority: "u=1, i",
    referer: `${origin}/`,
    "sec-fetch-dest": "script",
    "sec-fetch-mode": "no-cors",
    "sec-fetch-site": "same-origin",
    "sec-gpc": "1",
  };
}

export type GqlHeaderInput = {
  readonly origin: string;
  readonly sourceId: string;
  readonly sessionToken: string;
  readonly referer: string;
  readonly buildId?: string | null;
  readonly identSig?: string | null;
  readonly sessionIdentifier?: string | null;
};

export function buildGqlHeaders(input: GqlHeaderInput): Record<string, string> {
  const headers: Record<string, string> = {
    accept: "application/json",
    "accept-language": "en-US,en;q=0.9",
    "content-type": "application/json",
    origin: `https://${input.origin}`,
    priority: "u=1, i",
    referer: input.referer,
    "sec-fetch-dest": "empty",
    "sec-fetch-mode": "cors",
    "sec-fetch-site": "same-origin",
    "sec-gpc": "1",
    "shopify-checkout-client": "checkout-web/1.0",
    "shopify-checkout-source": `id="${input.sourceId}", type="cn"`,
    "x-checkout-one-session-token": input.sessionToken,
    "x-checkout-web-source-id": input.sourceId,
  };
  if (input.buildId) {
    headers["x-checkout-web-build-id"] = input.buildId;
    headers["x-checkout-web-deploy-stage"] = "production";
    headers["x-checkout-web-server-handling"] = "fast";
    headers["x-checkout-web-server-rendering"] = "yes";
  }
  if (input.identSig) headers["shopify-identification-signature"] = input.identSig;
  if (input.sessionIdentifier) {
    headers["x-checkout-web-checkout-session-identifier"] = input.sessionIdentifier;
  }
  return headers;
}