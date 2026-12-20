export const shopifyBuildId = "d7cec0622bd39227a19098e8b81d8d407ad92d51";

export const captchaChallenge = "comparison_challenge_type";

export const defaultSitekey = "1f2623b1-eb19-4916-8b43-084a8a785b23";

export type CookieJar = Map<string, Map<string, string>>;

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
  const parts: string[] = [];
  for (const [cookieHost, store] of jar) {
    if (host !== cookieHost && !host.endsWith(`.${cookieHost}`) && !cookieHost.endsWith(`.${host}`)) {
      continue;
    }
    for (const [name, value] of store) parts.push(`${name}=${value}`);
  }
  return parts.join("; ");
}

export type ShopifyFingerprint = {
  readonly userAgent: string;
  readonly secChUa: string;
  readonly uaPlatform: string;
  readonly acceptLanguage: string;
  readonly chromeMajor: string;
};

const chromeVersions = ["131.0.6778.86", "132.0.6834.110", "133.0.6943.98", "134.0.6998.45", "136.0.7103.92"];

export function createShopifyFingerprint(): ShopifyFingerprint {
  const full = chromeVersions[Math.floor(Math.random() * chromeVersions.length)] as string;
  const chromeMajor = full.split(".")[0] as string;
  return {
    userAgent: `Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${full} Safari/537.36`,
    secChUa: `"Not(A:Brand";v="8", "Chromium";v="${chromeMajor}", "Google Chrome";v="${chromeMajor}"`,
    uaPlatform: '"Windows"',
    acceptLanguage: "en-US,en;q=0.9",
    chromeMajor,
  };
}

export function browserHeaders(
  fingerprint: ShopifyFingerprint,
  extra: Record<string, string> = {},
): Record<string, string> {
  return {
    accept: "text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,image/apng,*/*;q=0.8",
    "accept-language": fingerprint.acceptLanguage,
    "cache-control": "no-cache",
    pragma: "no-cache",
    "sec-ch-ua": fingerprint.secChUa,
    "sec-ch-ua-mobile": "?0",
    "sec-ch-ua-platform": fingerprint.uaPlatform,
    "user-agent": fingerprint.userAgent,
    ...extra,
  };
}
