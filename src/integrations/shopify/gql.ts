import {
  PROPOSAL_DELIVERY_QUERY,
  RAW_POLL_QUERY,
  RAW_SUBMIT_MUTATION,
  SUBMIT_QUERY,
  POLL_QUERY,
} from "@/integrations/shopify/queries";
import {
  asRecord,
  asString,
  extractBetween,
} from "@/integrations/shopify/extract";
import { buildScriptHeaders, type HttpResponse, type ShopifySession } from "@/integrations/shopify/http";

export type GqlOutcome = {
  readonly response: HttpResponse | null;
  readonly text: string;
};

const hardcodedIds: Record<string, string> = {
  Proposal: "4489553d637c1a549275a233bde4401525073ddcd821e5ef8ba5f3cb7eb981e4",
  SubmitForCompletion: "87897af28ba65a3b993d7270e6acecafc49f1c0bf0419623a09fa673d3a256c1",
  PollForReceipt: "15a4bd77000454cb9d3d2bf92ca657ef3889f0e1448cdb2414be07ee2c83081b",
};

const rawQueries: Record<string, string | undefined> = {
  Proposal: PROPOSAL_DELIVERY_QUERY,
  SubmitForCompletion: SUBMIT_QUERY,
  PollForReceipt: POLL_QUERY,
};

const discoveryOperations = ["Proposal", "SubmitForCompletion", "PollForReceipt"] as const;

const idCache = new Map<string, Record<string, string>>();

export function currentPersistedId(operation: string): string {
  return hardcodedIds[operation] ?? "";
}

export function setPersistedId(operation: string, id: string): void {
  hardcodedIds[operation] = id;
}

export function isPersistedStale(text: string): boolean {
  return text.includes("PersistedQueryNotFound") || text.includes("PERSISTED_QUERY_NOT_FOUND");
}

export function isWafBlock(text: string): boolean {
  if (!text) return false;
  const lower = text.toLowerCase();
  if (lower.includes("<html") || lower.includes("<!doctype")) {
    return [
      "__cf_chl",
      "challenge-platform",
      "cf-browser-verification",
      "checking your browser",
      "just a moment",
      "attention required",
    ].some((signal) => lower.includes(signal));
  }
  return [
    '"ray_id"',
    '"ray id"',
    '"error code: 1020"',
    '"error code: 1015"',
    '"code":1020',
    '"code": 1020',
    '"code":1015',
    '"code": 1015',
    '"access denied"',
  ].some((signal) => lower.includes(signal));
}

export function looksLikeBlockOrThrottle(text: string | null | undefined): boolean {
  if (text === null || text === undefined) return true;
  const trimmed = text.trim();
  if (!trimmed) return true;
  const lower = trimmed.toLowerCase();
  if (isWafBlock(trimmed)) return true;
  if (trimmed.startsWith("<") || lower.includes("<!doctype") || lower.includes("<html")) return true;
  return [
    "too many requests",
    "rate limit",
    "rate-limit",
    "throttl",
    "something went wrong",
    "service unavailable",
    "temporarily unavailable",
    "access denied",
    "request blocked",
    "unusual traffic",
    "please try again",
    "try again later",
    "error code: 429",
    "error 429",
  ].some((signal) => lower.includes(signal));
}

const connectionErrorPatterns: readonly string[] = [
  "cannot connect",
  "failed to connect",
  "proxy",
  "connection refused",
  "connection reset",
  "connection error",
  "connection aborted",
  "tunnel connection",
  "proxy error",
  "proxyerror",
  "sslerror",
  "ssl error",
  "ssl:",
  "certificate",
  "handshake",
  "timed out",
  "timeout",
  "time out",
  "name resolution",
  "dns",
  "socket",
  "network is unreachable",
  "no route to host",
  "unreachable",
  "curl: (",
  "openssl",
  "getaddrinfo",
  "eof occurred",
];

export function looksLikeConnectionError(text: string | null | undefined): boolean {
  if (!text || typeof text !== "string") return false;
  const lower = text.toLowerCase();
  return connectionErrorPatterns.some((pattern) => lower.includes(pattern));
}

export function isCaptchaRequired(text: string | null | undefined): boolean {
  if (!text) return false;
  if (isWafBlock(text)) return false;
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return false;
  }
  const root = asRecord(parsed);
  const errors = Array.isArray(root.errors) ? root.errors : [];
  for (const entry of errors) {
    const error = asRecord(entry);
    const extensions = asRecord(error.extensions);
    const code = asString(extensions.code) || asString(error.code);
    if (code === "CAPTCHA_REQUIRED" || code === "CHECKPOINT_REQUIRED") return true;
  }
  const result = asRecord(asRecord(asRecord(asRecord(root.data).session).negotiate).result);
  const seller = asRecord(result.sellerProposal);
  const captcha = asRecord(seller.captcha);
  if (asString(captcha.__typename) === "Captcha") return true;
  return false;
}

export function extractRealErrorFromText(text: string | null | undefined): string | null {
  if (!text) return null;
  try {
    const parsed = JSON.parse(text) as unknown;
    const root = asRecord(parsed);
    const errors = root.errors;
    if (errors) {
      if (typeof errors === "string") return errors;
      if (Array.isArray(errors) && errors.length > 0) {
        const first = errors[0];
        if (first && typeof first === "object") {
          const record = first as Record<string, unknown>;
          const extensions = asRecord(record.extensions);
          const code = asString(extensions.code) || asString(record.code);
          const rawMessage = record.message;
          const message =
            typeof rawMessage === "string"
              ? rawMessage
              : rawMessage && typeof rawMessage === "object"
                ? JSON.stringify(rawMessage)
                : "";
          if (code && message) return `${code}: ${message}`;
          if (code) return code;
          if (message) return message;
        }
        if (typeof first === "string") return first;
      }
    }
    const submit = asRecord(asRecord(asRecord(root.data).submitForCompletion));
    const typeName = asString(submit.__typename);
    if (typeName === "SubmitRejected") {
      const submitErrors = Array.isArray(submit.errors) ? submit.errors : [];
      const first = submitErrors[0];
      if (first && typeof first === "object") {
        const record = first as Record<string, unknown>;
        const code = asString(record.code);
        const rawMessage =
          record.localizedMessage ?? record.nonLocalizedMessage ?? record.message;
        const message =
          typeof rawMessage === "string"
            ? rawMessage
            : rawMessage && typeof rawMessage === "object"
              ? JSON.stringify(rawMessage)
              : "";
        if (code && message) return `${code}: ${message}`;
        if (code) return code;
        if (message) return message;
      }
    }
    if (typeName === "SubmitFailed") {
      const reason = asString(submit.reason);
      if (reason) return reason;
    }
  } catch {
    return null;
  }
  return null;
}

const blockedCleanWords: ReadonlySet<string> = new Set([
  "skip_shop_pay",
  "auto_redirect",
  "edge_redirect",
  "locale",
  "true",
  "false",
  "null",
  "undefined",
]);

export function extractCleanResponse(message: string | null | undefined): string {
  if (!message) return "UNKNOWN_ERROR";
  let text = String(message);
  if (blockedCleanWords.has(text.toLowerCase().trim())) return "UNKNOWN_ERROR";
  text = text.replace(/<[^>]+>/g, "").trim();
  const patterns: readonly RegExp[] = [
    /(PAYMENTS_[A-Z_]+)/i,
    /(CARD_[A-Z_]+)/i,
    /(MERCHANDISE_[A-Z_]+)/i,
    /(DELIVERY_[A-Z_]+)/i,
    /(TOTAL_[A-Z_]+)/i,
    /(TAX_[A-Z_]+)/i,
    /([A-Z]+_[A-Z]+_[A-Z_]+)/i,
    /([A-Z]+_[A-Z_]+)/i,
    /\{"code":"([^"]+)/i,
  ];
  for (const pattern of patterns) {
    const matches = text.match(new RegExp(pattern.source, pattern.flags.includes("i") ? "gi" : "g"));
    if (!matches) continue;
    for (const match of matches) {
      const cleaned = match.replace(/[{:}'"\s]/g, "");
      if (cleaned.includes("_") && cleaned.length < 80) {
        if (!blockedCleanWords.has(cleaned.toLowerCase())) return cleaned.toUpperCase();
      }
    }
  }
  return text.slice(0, 120);
}

export async function discoverPersistedIds(
  session: ShopifySession,
  checkoutHtml: string,
  checkoutOrigin: string,
  headers: Record<string, string>,
): Promise<Record<string, string>> {
  const ids: Record<string, string> = {};

  for (const manifestUrl of [
    `https://${checkoutOrigin}/checkouts/internal/graphql/manifest`,
    `https://${checkoutOrigin}/checkout-web/assets/manifest.json`,
  ]) {
    try {
      const response = await session.request(manifestUrl, { method: "GET", headers });
      if (response.status === 200) {
        const text = await response.text();
        for (const operation of discoveryOperations) {
          const match = new RegExp(`"${operation}"\\s*:\\s*"([a-f0-9]{64})"`).exec(text);
          if (match?.[1]) ids[operation] = match[1];
        }
        if (Object.keys(ids).length === discoveryOperations.length) return ids;
      }
    } catch {
      // ignore
    }
  }

  const jsUrls: string[] = [];
  for (const match of checkoutHtml.matchAll(/src="(https?:\/\/[^"]+\.(?:js|mjs)[^"]*)"/g)) {
    if (match[1]) jsUrls.push(match[1]);
  }
  for (const match of checkoutHtml.matchAll(/src="(\/[^"]+\.(?:js|mjs)[^"]*)"/g)) {
    if (match[1]) jsUrls.push(`https://${checkoutOrigin}${match[1]}`);
  }
  for (const match of checkoutHtml.matchAll(/href="(https?:\/\/[^"]+\.(?:js|mjs)[^"]*)"/g)) {
    if (match[1]) jsUrls.push(match[1]);
  }
  const uniqueUrls = [...new Set(jsUrls)].slice(0, 30);
  if (uniqueUrls.length === 0) return ids;

  const scriptHeaders = buildScriptHeaders(checkoutOrigin);
  for (const url of uniqueUrls) {
    try {
      const response = await session.request(url, { method: "GET", headers: scriptHeaders });
      if (response.status !== 200) continue;
      const contentLength = Number(response.headers.get("content-length") ?? 0);
      if (contentLength > 3_000_000) continue;
      const text = await response.text();
      for (const operation of discoveryOperations) {
        if (ids[operation]) continue;
        for (const pattern of operationPatterns(operation)) {
          const match = pattern.exec(text);
          if (match?.[1]) {
            ids[operation] = match[1];
            break;
          }
        }
      }
      if (Object.keys(ids).length === discoveryOperations.length) break;
    } catch {
      continue;
    }
  }
  return ids;
}

function operationPatterns(operation: string): readonly RegExp[] {
  return [
    new RegExp(`"${operation}"\\s*:\\s*"([a-f0-9]{64})"`),
    new RegExp(`'${operation}'\\s*:\\s*'([a-f0-9]{64})'`),
    new RegExp(`\\.${operation}\\s*=\\s*"([a-f0-9]{64})"`),
    new RegExp(`\\b${operation}\\s*=\\s*([a-f0-9]{64})`),
    new RegExp(`"${operation}"\\s*,\\s*"([a-f0-9]{64})"`),
    new RegExp(`\\[\\s*"${operation}"\\s*,\\s*"([a-f0-9]{64})"`),
  ];
}

async function idsForBuild(
  buildId: string,
  session: ShopifySession,
  checkoutHtml: string,
  checkoutOrigin: string,
  headers: Record<string, string>,
): Promise<Record<string, string>> {
  if (buildId && idCache.has(buildId)) return idCache.get(buildId) as Record<string, string>;
  const ids = await discoverPersistedIds(session, checkoutHtml, checkoutOrigin, headers);
  if (Object.keys(ids).length > 0 && buildId) idCache.set(buildId, ids);
  return ids;
}

function throttleWait(response: HttpResponse | null, fallback = 1.5): number {
  if (!response) return fallback;
  const retryAfter = response.headers.get("retry-after");
  if (retryAfter) {
    const parsed = Number(retryAfter);
    if (Number.isFinite(parsed) && parsed > 0) return Math.max(parsed, 0.8);
  }
  return fallback;
}

async function rawHttpCall(
  session: ShopifySession,
  url: string,
  params: Record<string, string>,
  headers: Record<string, string>,
  jsonData: unknown,
  retries: number,
): Promise<GqlOutcome> {
  const query = new URLSearchParams(params).toString();
  const target = query ? `${url}?${query}` : url;
  let lastResponse: HttpResponse | null = null;
  let lastText = "";

  for (let attempt = 0; attempt <= retries; attempt += 1) {
    try {
      const response = await session.request(target, {
        method: "POST",
        headers,
        body: JSON.stringify(jsonData),
      });
      const text = await response.text();
      const stripped = text.trim();
      const is5xx = response.status === 502 || response.status === 503 || response.status === 504;
      const isHtml = stripped.startsWith("<!DOCTYPE") || stripped.startsWith("<html");

      if (attempt < retries && is5xx) {
        const wait = throttleWait(response, 0.5);
        await Bun.sleep(wait * 1000);
        lastResponse = response;
        lastText = text;
        continue;
      }

      if (isHtml) {
        return { response, text: "Change Proxy" };
      }
      return { response, text };
    } catch {
      return { response: null, text: "Change Proxy" };
    }
  }
  return { response: lastResponse, text: lastText };
}

function stripNoneVars(variables: unknown): Record<string, unknown> {
  if (!variables || typeof variables !== "object" || Array.isArray(variables)) {
    return {};
  }
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(variables as Record<string, unknown>)) {
    if (value !== null && value !== undefined) out[key] = value;
  }
  return out;
}

export type GqlRequest = {
  readonly operationName: string;
  readonly variables: Record<string, unknown>;
};

export async function gql(
  session: ShopifySession,
  operationName: string,
  headers: Record<string, string>,
  payload: Record<string, unknown>,
  checkoutHtml: string | null,
  checkoutOrigin: string | null,
  buildId: string | null,
): Promise<GqlOutcome> {
  const retries =
    operationName === "Proposal" || operationName === "PollForReceipt" ? 1 : 0;
  const currentId = currentPersistedId(operationName);
  const cleanVars = stripNoneVars(payload.variables);
  let lastResponse: HttpResponse | null = null;
  let lastText = "";

  if (currentId && checkoutOrigin) {
    const url = `https://${checkoutOrigin}/checkouts/internal/graphql/persisted`;
    const outcome = await rawHttpCall(
      session,
      url,
      { operationName },
      headers,
      { ...payload, variables: cleanVars, id: currentId },
      retries,
    );
    lastResponse = outcome.response;
    lastText = outcome.text;
    if (!isPersistedStale(lastText)) return outcome;
  }

  if (checkoutHtml && checkoutOrigin) {
    const freshIds = await idsForBuild(buildId ?? "", session, checkoutHtml, checkoutOrigin, headers);
    const newId = freshIds[operationName];
    if (newId && newId !== currentId) {
      setPersistedId(operationName, newId);
      const url = `https://${checkoutOrigin}/checkouts/internal/graphql/persisted`;
      const outcome = await rawHttpCall(
        session,
        url,
        { operationName },
        headers,
        { ...payload, variables: cleanVars, id: newId },
        retries,
      );
      if (!isPersistedStale(outcome.text)) return outcome;
      lastResponse = outcome.response;
      lastText = outcome.text;
    }
  }

  const rawQuery = rawQueries[operationName];
  if (rawQuery && checkoutOrigin) {
    const url = `https://${checkoutOrigin}/checkouts/unstable/graphql`;
    const outcome = await rawHttpCall(
      session,
      url,
      { operationName },
      headers,
      { query: rawQuery, variables: cleanVars, operationName },
      retries,
    );
    if (outcome.text && outcome.text !== "Change Proxy") return outcome;
    lastResponse = outcome.response;
    lastText = outcome.text;
  }

  if (!lastText) return { response: lastResponse, text: "Change Proxy" };
  return { response: lastResponse, text: lastText };
}

export const RAW_SUBMIT = RAW_SUBMIT_MUTATION;
export const RAW_POLL = RAW_POLL_QUERY;
export { extractBetween };