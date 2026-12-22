const apiBase = "https://freedomainmail.com/api/v1";
const requestTimeoutMs = 35_000;
const userAgent =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

const codePatterns: readonly RegExp[] = [
  /(?:code|otp|pin|password)\b[^0-9]{0,20}(\d{4,8})\b/i,
  /\b(\d{6})\b/,
  /\b(\d{4,8})\b/,
];

export type TempMailAddress = {
  readonly id: string;
  readonly address: string;
  readonly domain: string;
  readonly messageCount: number;
  readonly receiving: boolean;
};

export type TempMailMessage = {
  readonly id: string;
  readonly from?: string;
  readonly subject?: string;
  readonly preview?: string;
  readonly body?: string;
  readonly html?: string;
  readonly receivedAt?: string;
};

export type TempMailOptions = {
  readonly apiKey?: string;
  readonly baseUrl?: string;
};

export type TempMail = {
  readonly createAddress: (options?: { domain?: string; name?: string }) => Promise<TempMailAddress>;
  readonly deleteAddress: (addressId: string) => Promise<void>;
  readonly listMessages: (address: string) => Promise<readonly TempMailMessage[]>;
  readonly waitForCode: (address: string, timeoutMs?: number) => Promise<string>;
  readonly waitForLink: (address: string, timeoutMs?: number) => Promise<string>;
};

type JsonRecord = Record<string, unknown>;

function extractCode(texts: readonly (string | undefined)[]): string | undefined {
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

function stringField(record: JsonRecord, keys: readonly string[]): string | undefined {
  for (const key of keys) {
    const value = record[key];
    if (typeof value === "string" && value.trim()) {
      return value.trim();
    }
  }
  return undefined;
}

function toAddress(payload: unknown): TempMailAddress {
  const record = (typeof payload === "object" && payload !== null ? payload : {}) as JsonRecord;
  return {
    id: stringField(record, ["id"]) ?? "",
    address: stringField(record, ["address"]) ?? "",
    domain: stringField(record, ["domain"]) ?? "",
    messageCount: typeof record.message_count === "number" ? record.message_count : 0,
    receiving: record.receiving !== false,
  };
}

function toMessage(payload: unknown): TempMailMessage {
  const record = (typeof payload === "object" && payload !== null ? payload : {}) as JsonRecord;
  return {
    id: stringField(record, ["id"]) ?? "",
    from: stringField(record, ["from"]),
    subject: stringField(record, ["subject"]),
    preview: stringField(record, ["preview"]),
    body: stringField(record, ["body", "text"]),
    html: stringField(record, ["html"]),
    receivedAt: stringField(record, ["received_at", "receivedAt"]),
  };
}

export function createTempMail(fetchImpl: typeof fetch, options: TempMailOptions = {}): TempMail {
  const apiKey = options.apiKey || Bun.env.FDM_KEY;
  if (!apiKey) {
    throw new Error("FDM_KEY is not configured.");
  }
  const base = (options.baseUrl ?? apiBase).replace(/\/+$/, "");

  const request = async (
    method: string,
    path: string,
    query?: Record<string, string | number>,
  ): Promise<{ status: number; body: unknown }> => {
    const url = new URL(`${base}${path}`);
    if (query) {
      for (const [key, value] of Object.entries(query)) {
        url.searchParams.set(key, String(value));
      }
    }
    const response = await fetchImpl(url.toString(), {
      method,
      headers: {
        authorization: `Bearer ${apiKey}`,
        accept: "application/json",
        "user-agent": userAgent,
      },
      signal: AbortSignal.timeout(requestTimeoutMs),
    });
    const raw = await response.text();
    let body: unknown = {};
    if (raw) {
      try {
        body = JSON.parse(raw);
      } catch {
        body = {};
      }
    }
    return { status: response.status, body };
  };

  const createAddress: TempMail["createAddress"] = async (createOptions = {}) => {
    const url = new URL(`${base}/addresses`);
    const response = await fetchImpl(url.toString(), {
      method: "POST",
      headers: {
        authorization: `Bearer ${apiKey}`,
        accept: "application/json",
        "content-type": "application/json",
        "user-agent": userAgent,
      },
      body: JSON.stringify({
        ...(createOptions.domain ? { domain: createOptions.domain } : {}),
        ...(createOptions.name ? { name: createOptions.name } : {}),
      }),
      signal: AbortSignal.timeout(requestTimeoutMs),
    });
    if (response.status >= 400) {
      throw new Error(`temp mail createAddress failed with ${response.status}`);
    }
    const payload = (await response.json()) as JsonRecord;
    return toAddress(payload.address);
  };

  const listMessages: TempMail["listMessages"] = async (address) => {
    const { status, body } = await request("GET", "/messages", { address });
    if (status >= 400) {
      throw new Error(`temp mail listMessages failed with ${status}`);
    }
    const record = (typeof body === "object" && body !== null ? body : {}) as JsonRecord;
    const items = Array.isArray(record.messages) ? record.messages : [];
    return items.map(toMessage);
  };

  const scanCode = async (address: string): Promise<string | undefined> => {
    try {
      const messages = await listMessages(address);
      for (const message of messages.slice(0, 5)) {
        let { body, html } = message;
        if (message.id && !body && !html) {
          const full = await request("GET", `/messages/${encodeURIComponent(message.id)}`);
          if (full.status < 400) {
            const detail = toMessage(full.body);
            body = detail.body;
            html = detail.html;
          }
        }
        const code = extractCode([message.subject, message.preview, body, html]);
        if (code) {
          return code;
        }
      }
    } catch {
      return undefined;
    }
    return undefined;
  };

  const waitForCode: TempMail["waitForCode"] = async (address, timeoutMs = 90_000) => {
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
      const remaining = Math.max(1, Math.ceil((deadline - Date.now()) / 1000));
      const { status, body } = await request("GET", "/code", {
        address,
        wait: Math.min(remaining, 30),
      });
      if (status < 300) {
        const record = (typeof body === "object" && body !== null ? body : {}) as JsonRecord;
        const code = stringField(record, ["code"]);
        if (code) {
          return code;
        }
      }
      const scanned = await scanCode(address);
      if (scanned) {
        return scanned;
      }
      await new Promise((resolve) => setTimeout(resolve, 2000));
    }
    throw new Error(`no OTP for ${address} within ${timeoutMs}ms`);
  };

  const waitForLink: TempMail["waitForLink"] = async (address, timeoutMs = 90_000) => {
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
      const remaining = Math.max(1, Math.ceil((deadline - Date.now()) / 1000));
      const { status, body } = await request("GET", "/links", {
        address,
        wait: Math.min(remaining, 30),
      });
      if (status < 300) {
        const record = (typeof body === "object" && body !== null ? body : {}) as JsonRecord;
        const link = stringField(record, ["link", "url"]);
        if (link) {
          return link;
        }
      }
      await new Promise((resolve) => setTimeout(resolve, 2000));
    }
    throw new Error(`no verification link for ${address} within ${timeoutMs}ms`);
  };

  return {
    createAddress,
    async deleteAddress(addressId) {
      const { status } = await request("DELETE", `/addresses/${encodeURIComponent(addressId)}`);
      if (status >= 400) {
        throw new Error(`temp mail deleteAddress failed with ${status}`);
      }
    },
    listMessages,
    waitForCode,
    waitForLink,
  };
}