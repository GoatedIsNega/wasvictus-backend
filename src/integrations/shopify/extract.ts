export function firstGroup(text: string, patterns: readonly RegExp[]): string {
  for (const pattern of patterns) {
    const match = pattern.exec(text);
    if (match?.[1]) return match[1].trim();
  }
  return "";
}

export function extractSessionToken(html: string, headers: Headers): string {
  const cookies = headers.getSetCookie ? headers.getSetCookie() : [];
  for (const value of cookies) {
    const match = /checkout_one_session_token=([^;]+)/.exec(value);
    if (match?.[1]) return match[1].trim();
  }
  const headerToken = headers.get("x-checkout-one-session-token");
  if (headerToken) return headerToken.trim();
  return firstGroup(html, [
    /name=["']serialized-sessionToken["'][^>]*content=["']&quot;([^&]+)&quot;/i,
    /name=["']serialized-sessionToken["'][^>]*content=["']([^"']+)["']/i,
    /"serializedSessionToken"\s*:\s*"([^"]+)"/,
    /data-session-token=["']([^"']+)["']/i,
    /"sessionToken"\s*:\s*"([A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+)"/,
  ]);
}

export function extractQueueToken(html: string): string {
  return firstGroup(html, [
    /name=["']serialized-queueToken["'][^>]*content=["']&quot;([^&]+)&quot;/i,
    /name=["']serialized-queueToken["'][^>]*content=["']([^"']+)["']/i,
    /queueToken&quot;:&quot;([^&]+)&quot;/,
    /"queueToken"\s*:\s*"([^"]+)"/,
    /queueToken=([^&;]+)/,
  ]);
}

export function extractCheckoutUrl(html: string, finalUrl: string, location: string | null): string {
  const fromHtml = firstGroup(html, [
    /<meta name="serialized-initial-url" content="&quot;(https:\/\/[^&]+\/checkouts\/[^&]+)&quot;"/i,
    /window\.location\s*=\s*["'](https:\/\/[^"']+\/checkouts\/[^"']+)["']/i,
  ]);
  if (fromHtml) return fromHtml;
  if (location && location.includes("/checkouts/")) return location;
  if (finalUrl.includes("/checkouts/")) return finalUrl;
  return "";
}

export function extractCheckoutToken(checkoutUrl: string): string {
  const match = /\/cn\/([^/?]+)/.exec(checkoutUrl);
  return match?.[1] ?? "";
}

export function extractStableId(html: string): string {
  return firstGroup(html, [/stableId&quot;:&quot;([a-zA-Z0-9_-]+)&quot;/]);
}

export function extractPaymentMethodIdentifier(html: string): string {
  return firstGroup(html, [/paymentMethodIdentifier&quot;:&quot;([a-zA-Z0-9_-]+)&quot;/]);
}

export function extractCheckoutSignature(html: string): string {
  return firstGroup(html, [
    /checkoutCardsinkCallerIdentificationSignature&quot;:&quot;(eyJ[a-zA-Z0-9_-]+\.[a-zA-Z0-9_-]+\.[a-zA-Z0-9_-]+)&quot;/,
    /checkoutCardsinkCallerIdentificationSignature&quot;:&quot;([a-zA-Z0-9_-]+)&quot;/,
  ]);
}

export function extractCurrency(html: string): string {
  return firstGroup(html, [/&quot;currencyCode&quot;:&quot;([A-Z]{3})&quot;/]);
}

export function extractCountryCode(html: string): string {
  return firstGroup(html, [/&quot;countryCode&quot;:&quot;([A-Z]{2})&quot;,&quot;/]);
}

const gatewayNames: Readonly<Record<string, string>> = {
  shopify_payments: "Shopify Payments",
  shop_pay: "Shop Pay",
};

export function prettyGateway(name: string): string {
  const normalized = name.trim().toLowerCase();
  if (!normalized) return "";
  const mapped = gatewayNames[normalized];
  if (mapped) return mapped;
  if (normalized.includes("shopify_payments")) return "Shopify Payments";
  if (normalized.includes("shop_pay") || normalized.includes("shoppay")) return "Shop Pay";
  if (normalized.includes("paypal")) return "PayPal";
  if (normalized.includes("google") && normalized.includes("pay")) return "Google Pay";
  if (normalized.includes("apple") && normalized.includes("pay")) return "Apple Pay";
  return name.trim();
}

export function extractPageGateway(html: string): string {
  const gateways = [
    ...html.matchAll(
      /&quot;id&quot;:&quot;gid:\/\/shopify\/(DirectPaymentGateway|ManualPaymentGateway|OffsitePaymentGateway)\/\d+&quot;,&quot;name&quot;:&quot;([^&]+)&quot;/g,
    ),
  ].map((match) => ({ kind: match[1] ?? "", name: match[2] ?? "" }));

  for (const gateway of gateways) {
    if (gateway.kind === "DirectPaymentGateway") {
      const pretty = prettyGateway(gateway.name);
      if (pretty) return pretty;
    }
  }
  for (const gateway of gateways) {
    const pretty = prettyGateway(gateway.name);
    if (pretty) return pretty;
  }

  const apps = [
    ...html.matchAll(/appName&quot;:&quot;([a-zA-Z0-9_-]+)&quot;/g),
    ...html.matchAll(/"appName"\s*:\s*"([a-zA-Z0-9_-]+)"/g),
  ].map((match) => match[1] ?? "");

  for (const app of apps) {
    const lower = app.toLowerCase();
    if (["captcha", "analytics", "shipping", "delivery", "discount"].some((skip) => lower.includes(skip))) {
      continue;
    }
    if (lower.includes("shopify-payments")) return "Shopify Payments";
    if (lower.includes("paypal")) return "PayPal";
    if (lower.includes("shop-pay")) return "Shop Pay";
    if (lower.includes("google-pay")) return "Google Pay";
    if (lower.includes("apple-pay")) return "Apple Pay";
    if (lower.includes("adyen")) return "Adyen";
    if (lower.includes("braintree")) return "Braintree";
    if (lower.includes("klarna")) return "Klarna";
    if (lower.includes("afterpay")) return "Afterpay";
    if (lower.includes("amazon")) return "Amazon Pay";
  }
  return "";
}

export function extractCaptchaSitekey(html: string): string {
  return firstGroup(html, [
    /data-sitekey=["']([0-9a-f-]{36})["']/i,
    /siteKey&quot;:&quot;([0-9a-f-]{36})/i,
    /"siteKey"\s*:\s*"([0-9a-f-]{36})"/i,
    /"sitekey"\s*:\s*"([0-9a-f-]{36})"/i,
  ]);
}

export function extractCaptchaRqdata(html: string): string {
  return firstGroup(html, [
    /rqdata&quot;:&quot;([^&"]{10,})&quot;/,
    /"rqdata"\s*:\s*"([^"]{10,})"/,
  ]);
}
