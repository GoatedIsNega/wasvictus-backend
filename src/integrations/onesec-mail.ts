import type { TempMail, TempMailAddress, TempMailMessage } from "@/integrations/temp-mail";

const baseUrl = "https://1sec.email";
const requestTimeoutMs = 20_000;
const pollIntervalMs = 2_000;
const userAgent =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

const codePatterns: readonly RegExp[] = [
  /(?:code|otp|pin|password)\b[^0-9]{0,20}(\d{4,8})\b/i,
  /\b(\d{6})\b/,
  /\b(\d{4,8})\b/,
];

export type OneSecMailOptions = {
  readonly domain?: string;
  readonly prefix?: string;
  readonly baseUrl?: string;
};

type JsonRecord = Record<string, unknown>;

function stringField(record: JsonRecord, keys: readonly string[]): string | undefined {
  for (const key of keys) {
    const value = record[key];
    if (typeof value === "string" && value.trim()) {
      return value.trim();
    }
  }
  return undefined;
}

function randomPrefix(): string {
  const suffix = crypto.randomUUID().replace(/-/g, "").slice(0, 10);
  return `qa-${suffix}`;
}

function recordOf(payload: unknown): JsonRecord {
  return (typeof payload === "object" && payload !== null ? payload : {}) as JsonRecord;
}

function extractCodeFromText(texts: readonly (string | undefined)[]): string | undefined {
  for (const pattern of codePatterns) {
    for (const text of texts) {
      if (!text) {
        continue;
      }
      const match = pattern.exec(text);
      if (match?.[1]) {
        return match[1];
      }
    }
  }
  return undefined;
}

function extractLinkFromText(texts: readonly (string | undefined)[]): string | undefined {
  for (const text of texts) {
    if (!text) {
      continue;
    }
    const match = /https?:\/\/[^\s"'<>)]+/i.exec(text);
    if (match?.[0]) {
      return match[0];
    }
  }
  return undefined;
}

function toMessage(payload: unknown): TempMailMessage & {
  readonly otp: string | null;
  readonly links: readonly string[];
} {
  const record = recordOf(payload);
  const extracted = recordOf(record.extracted);
  const otp = stringField(extracted, ["otp"]);
  const links = Array.isArray(extracted.verificationLinks)
    ? extracted.verificationLinks.filter((v): v is string => typeof v === "string")
    : [];
  return {
    id: stringField(record, ["id"]) ?? "",
    from: stringField(record, ["from"]),
    subject: stringField(record, ["subject"]),
    body: stringField(record, ["text", "body"]),
    html: stringField(record, ["html"]),
    receivedAt: stringField(record, ["date", "received_at"]),
    otp: otp ?? null,
    links,
  };
}

export function createOneSecMail(fetchImpl: typeof fetch, options: OneSecMailOptions = {}): TempMail {
  const base = (options.baseUrl ?? baseUrl).replace(/\/+$/, "");

  const jsonRequest = async (
    method: string,
    path: string,
    body?: unknown,
  ): Promise<{ status: number; body: unknown }> => {
    const response = await fetchImpl(`${base}${path}`, {
      method,
      headers: {
        accept: "application/json",
        "user-agent": userAgent,
        ...(body !== undefined ? { "content-type": "application/json" } : {}),
      },
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
      signal: AbortSignal.timeout(requestTimeoutMs),
    });
    const raw = await response.text();
    let parsed: unknown = {};
    if (raw) {
      try {
        parsed = JSON.parse(raw);
      } catch {
        parsed = {};
      }
    }
    return { status: response.status, body: parsed };
  };

  const messagesPath = (address: string) =>
    `/api/v1/mailbox/${encodeURIComponent(address)}/messages`;

  const createAddress: TempMail["createAddress"] = async (createOptions = {}) => {
    const prefix = createOptions.name ?? options.prefix ?? randomPrefix();
    const domain = createOptions.domain ?? options.domain ?? "1sec.email";
    const { status, body } = await jsonRequest("POST", "/api/v1/mailbox", { prefix, domain });
    if (status >= 400) {
      throw new Error(`1sec.email createAddress failed with ${status}`);
    }
    const record = recordOf(body);
    return {
      id: stringField(record, ["localPart"]) ?? prefix,
      address: stringField(record, ["address"]) ?? `${prefix}@${domain}`,
      domain: stringField(record, ["domain"]) ?? domain,
      messageCount: 0,
      receiving: true,
    } satisfies TempMailAddress;
  };

  const listMessages: TempMail["listMessages"] = async (address) => {
    const { status, body } = await jsonRequest(
      "GET",
      `${messagesPath(address)}?includeHtml=false`,
    );
    if (status >= 400) {
      throw new Error(`1sec.email listMessages failed with ${status}`);
    }
    const record = recordOf(body);
    const items = Array.isArray(record.messages) ? record.messages : [];
    return items.map(toMessage);
  };

  const waitForCode: TempMail["waitForCode"] = async (address, timeoutMs = 90_000) => {
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
      if (Date.now() > deadline) {
        break;
      }
      const messages = await listMessages(address);
      for (const message of messages.slice(-5)) {
        const enriched = message as TempMailMessage & {
          readonly otp?: string | null;
          readonly links?: readonly string[];
        };
        if (enriched.otp) {
          return enriched.otp;
        }
        const fallback = extractCodeFromText([
          message.subject,
          message.body,
          message.html,
          ...(enriched.links ?? []),
        ]);
        if (fallback) {
          return fallback;
        }
      }
      await new Promise((resolve) => setTimeout(resolve, pollIntervalMs));
    }
    throw new Error(`no OTP for ${address} within ${timeoutMs}ms`);
  };

  const waitForLink: TempMail["waitForLink"] = async (address, timeoutMs = 90_000) => {
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
      if (Date.now() > deadline) {
        break;
      }
      const messages = await listMessages(address);
      for (const message of messages.slice(-5)) {
        const enriched = message as TempMailMessage & { readonly links?: readonly string[] };
        if (enriched.links && enriched.links.length > 0) {
          const link = enriched.links[0];
          if (link) {
            return link;
          }
        }
        const fallback = extractLinkFromText([message.body, message.html]);
        if (fallback) {
          return fallback;
        }
      }
      await new Promise((resolve) => setTimeout(resolve, pollIntervalMs));
    }
    throw new Error(`no verification link for ${address} within ${timeoutMs}ms`);
  };

  return {
    createAddress,
    async deleteAddress(address) {
      const { status } = await jsonRequest("DELETE", messagesPath(address));
      if (status >= 400) {
        throw new Error(`1sec.email deleteAddress failed with ${status}`);
      }
    },
    listMessages,
    waitForCode,
    waitForLink,
  };
}