export type JsonRecord = Record<string, unknown>;

export function asRecord(value: unknown): JsonRecord {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as JsonRecord)
    : {};
}

export function asArray(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

export function asString(value: unknown): string {
  return typeof value === "string" ? value : "";
}

export function extractBetween(text: string, start: string, end: string): string | null {
  if (!text || !start || !end) return null;
  const startIndex = text.indexOf(start);
  if (startIndex < 0) return null;
  const afterStart = text.slice(startIndex + start.length);
  const endIndex = afterStart.indexOf(end);
  if (endIndex < 0) return null;
  const result = afterStart.slice(0, endIndex);
  return result || null;
}

export function firstGroup(text: string, patterns: readonly RegExp[]): string {
  for (const pattern of patterns) {
    const match = pattern.exec(text);
    if (match?.[1]) return match[1].trim();
  }
  return "";
}

const ENTITY_MAP: Readonly<Record<string, string>> = {
  "&quot;": '"',
  "&amp;": "&",
  "&#39;": "'",
};

export function unescapeHtml(text: string): string {
  return text.replace(/&quot;|&amp;|&#39;/g, (entity) => ENTITY_MAP[entity] ?? entity);
}

export function extractSessionToken(html: string, headers: Headers): string {
  const headerToken = headers.get("x-checkout-one-session-token");
  if (headerToken) return headerToken.trim();

  for (const [start, end] of [
    ["name=serialized-sessionToken content='\"", "\"'"],
    ['name="serialized-sessionToken" content=\'"', '"\'' ],
    ['name="serialized-sessionToken" content="&quot;', "&quot;"],
    ['name="serialized-sessionToken" content="', '"'],
    ['"serializedSessionToken":"', '"'],
    ['data-session-token="', '"'],
    ['"sessionToken":"', '"'],
  ] as const) {
    const found = extractBetween(html, start, end);
    if (found) return found.replace(/&quot;/g, "").trim().replace(/^["']|["']$/g, "");
  }
  return "";
}

export function extractQueueToken(html: string): string {
  const found =
    extractBetween(html, "queueToken&quot;:&quot;", "&quot;") ??
    extractBetween(html, '"queueToken":"', '"');
  return found ? found.replace(/&quot;/g, "").trim() : "";
}

export function extractCheckoutSourceId(checkoutUrl: string): string {
  const match = /\/checkouts\/cn\/([^/?]+)/.exec(checkoutUrl);
  return match?.[1] ?? "";
}

function findStableIdInGraphql(graphqlText: string, unescaped: string): string {
  const merchLine = /"merchandiseLines"\s*:\s*\[\s*\{[^{}]*"stableId"\s*:\s*"([^"]+)"/.exec(
    unescaped,
  );
  if (merchLine?.[1]) return merchLine[1];
  const uuidLike =
    /"stableId"\s*:\s*"([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12})"/.exec(
      unescaped,
    );
  if (uuidLike?.[1]) return uuidLike[1];

  const sg = /"merchandiseLines"\s*:\s*\[\s*\{[^{}]*"stableId"\s*:\s*"([^"]+)"/.exec(graphqlText);
  if (sg?.[1]) return sg[1];
  const sgUuid =
    /"stableId"\s*:\s*"([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12})"/.exec(
      graphqlText,
    );
  return sgUuid?.[1] ?? "";
}

export function extractStableId(html: string): string {
  const unescaped = unescapeHtml(html);
  for (const pattern of [
    /name="serialized-graphql" content="([^"]+)"/,
    /name=serialized-graphql content='([^']+)'/,
    /name=serialized-graphql content="([^"]+)"/,
  ] as const) {
    const match = pattern.exec(html);
    if (match?.[1]) {
      const graphql = unescapeHtml(match[1]);
      const found = findStableIdInGraphql(graphql, unescaped);
      if (found) return found;
    }
  }
  const buyer = /"buyerProposal"[^{}]*"merchandiseLines"\s*:\s*\[\s*\{[^{}]*"stableId"\s*:\s*"([^"]+)"/.exec(
    unescaped,
  );
  if (buyer?.[1]) return buyer[1];
  const anyLine = /"merchandiseLines"\s*:\s*\[\s*\{[^{}]*"stableId"\s*:\s*"([^"]+)"/.exec(unescaped);
  if (anyLine?.[1]) return anyLine[1];
  const anyUuid =
    /"stableId"\s*:\s*"([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12})"/.exec(
      unescaped,
    );
  return anyUuid?.[1] ?? "";
}

export function extractMerchandiseId(html: string, variantId: string): string {
  const found =
    extractBetween(html, "ProductVariantMerchandise/", "&quot;") ??
    extractBetween(
      html,
      '"merchandiseId":"gid://shopify/ProductVariantMerchandise/',
      '"',
    );
  return found ?? variantId;
}

export function extractTaxesIncluded(html: string): boolean {
  return /"taxesIncluded"\s*:\s*true/.test(unescapeHtml(html));
}

export function extractCurrency(html: string): string {
  const unescaped = unescapeHtml(html);
  const presentment = /"presentmentCurrency"\s*:\s*"([A-Z]{3})"/.exec(unescaped);
  if (presentment?.[1]) return presentment[1];
  const code = /"currencyCode"\s*:\s*"([A-Z]{3})"/.exec(unescaped);
  return code?.[1] ?? "";
}

export type BuyerIdentityInfo = {
  readonly currency: string;
  readonly countryCode: string;
};

export function extractBuyerIdentity(html: string): BuyerIdentityInfo {
  const unescaped = unescapeHtml(html);
  const pair =
    /"presentmentCurrency"\s*:\s*"([A-Z]{3})"\s*,\s*"countryCode"\s*:\s*"([A-Z]{2})"/.exec(
      unescaped,
    );
  if (pair?.[1] && pair[2]) return { currency: pair[1], countryCode: pair[2] };
  const countryOnly = /"countryCode"\s*:\s*"([A-Z]{2})"\s*,\s*"market"/.exec(unescaped);
  return { currency: "", countryCode: countryOnly?.[1] ?? "" };
}

export function extractBuildId(html: string): string {
  const match = /"commitSha"\s*:\s*"([a-f0-9]{40})"/.exec(unescapeHtml(html));
  return match?.[1] ?? "";
}

export const PCI_BUILD_ID = "09497de";

export function extractPciBuild(html: string): string {
  const match = /checkout\.pci\.shopifyinc\.com\/build\/([a-f0-9]{7,8})\//.exec(unescapeHtml(html));
  return match?.[1] ?? PCI_BUILD_ID;
}

export function extractTransformerFingerprint(html: string): string {
  const unescaped = unescapeHtml(html);
  const match =
    /"transformerFingerprintV2"\s*:\s*"([^"]+)"/.exec(unescaped) ??
    /transformerFingerprintV2&quot;:&quot;([^&]+)&quot;/.exec(html);
  return match?.[1] ?? "";
}

export function extractIdentificationSignature(html: string): string {
  const unescaped = unescapeHtml(html);
  const patterns: readonly RegExp[] = [
    /checkoutCardsinkCallerIdentificationSignature":"([^"]+)"/,
    /"identificationSignature"\s*:\s*"([^"]+)"/,
    /"callerIdentificationSignature"\s*:\s*"([^"]+)"/,
    /"identification_signature"\s*:\s*"([^"]+)"/,
    /checkoutCardsinkCallerIdentificationSignature&quot;:&quot;([^&]+)&quot;/,
    /identificationSignature&quot;:&quot;([^&]+)&quot;/,
  ];
  for (const pattern of patterns) {
    const match = pattern.exec(unescaped) ?? pattern.exec(html);
    if (match?.[1]) return match[1].replace(/&quot;/g, "").trim().replace(/^["']|["']$/g, "");
  }
  return "";
}

export type ScriptSignature = {
  readonly signature: string;
  readonly signatureUuid: string;
};

export function extractScriptSignature(html: string): ScriptSignature {
  const unescaped = unescapeHtml(html);
  const sig =
    /"signature"\s*:\s*"([^"]+)"/.exec(unescaped) ??
    /signature&quot;:&quot;([^&]+)&quot;/.exec(html);
  const uuid =
    /"signatureUuid"\s*:\s*"([^"]+)"/.exec(unescaped) ??
    /signatureUuid&quot;:&quot;([^&]+)&quot;/.exec(html);
  return {
    signature: sig?.[1]?.replace(/&quot;/g, "").trim().replace(/^["']|["']$/g, "") ?? "",
    signatureUuid: uuid?.[1]?.replace(/&quot;/g, "").trim().replace(/^["']|["']$/g, "") ?? "",
  };
}

export function extractPaymentSessionScope(html: string): string {
  const unescaped = unescapeHtml(html);
  for (const pattern of [
    /"paymentSessionScope":"([^"]+)"/,
    /paymentSessionScope&quot;:&quot;([^&]+)&quot;/,
    /"payment_session_scope":"([^"]+)"/,
  ] as const) {
    const match = pattern.exec(unescaped) ?? pattern.exec(html);
    if (match?.[1]) return match[1];
  }
  return "";
}

export function extractPaymentMethodIdentifier(html: string): string {
  return firstGroup(html, [
    /paymentMethodIdentifier&quot;:&quot;([a-zA-Z0-9_-]+)&quot;/,
    /"paymentMethodIdentifier"\s*:\s*"([a-zA-Z0-9_-]+)"/,
  ]);
}

export function extractSessionIdentifier(html: string): string {
  for (const [start, end] of [
    ["name=serialized-checkoutSessionIdentifier content='\"", "\"'"],
    ['name="serialized-checkoutSessionIdentifier" content=\'"', '"\'' ],
    ['name="serialized-checkoutSessionIdentifier" content="', '"'],
    ['name="serialized-checkoutSessionIdentifier" content="&quot;', "&quot;"],
  ] as const) {
    const found = extractBetween(html, start, end);
    if (found) return found.replace(/&quot;/g, "").trim().replace(/^["']|["']$/g, "");
  }
  return "";
}

export function extractSourceToken(html: string): string {
  for (const [start, end] of [
    ["name=serialized-sourceToken content='\"", "\"'"],
    ['name="serialized-sourceToken" content=\'"', '"\'' ],
    ['name="serialized-sourceToken" content="', '"'],
    ['name="serialized-sourceToken" content="&quot;', "&quot;"],
  ] as const) {
    const found = extractBetween(html, start, end);
    if (found) return found.replace(/&quot;/g, "").trim().replace(/^["']|["']$/g, "");
  }
  return "";
}

export function extractSourceType(html: string): string {
  for (const [start, end] of [
    ["name=serialized-sourceType content='\"", "\"'"],
    ['name="serialized-sourceType" content=\'"', '"\'' ],
    ['name="serialized-sourceType" content="', '"'],
    ['name="serialized-sourceType" content="&quot;', "&quot;"],
  ] as const) {
    const found = extractBetween(html, start, end);
    if (found) return found.replace(/&quot;/g, "").trim().replace(/^["']|["']$/g, "");
  }
  return "cn";
}

export function extractCheckoutUrl(
  html: string,
  finalUrl: string,
  location: string | null,
): string {
  const fromMeta = /<meta name="serialized-initial-url" content="&quot;(https:\/\/[^&]+\/checkouts\/[^&]+)&quot;"/.exec(
    html,
  );
  if (fromMeta?.[1]) return fromMeta[1];
  if (finalUrl.includes("/checkouts/")) return finalUrl;
  if (location && location.includes("/checkouts/")) return location;
  return "";
}