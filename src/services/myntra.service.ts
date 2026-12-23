import { AppError } from "@/core/errors";
import type { FallbackProxyPool } from "@/integrations/fallback-proxy";
import {
  trimMyntraCookie,
  verifyMyntraCookie,
  type MyntraVerifyResult,
} from "@/integrations/checkouters/myntra";
import type { MyntraSessionRepository } from "@/repositories/myntra-session.repository";
import type { CheckouterService } from "@/services/checkouter.service";

export type MyntraService = {
  readonly saveSession: (
    telegramId: string,
    cookie: string,
    proxy?: string,
  ) => Promise<MyntraSaveResult>;
  readonly clearSession: (telegramId: string) => Promise<boolean>;
  readonly sessionStatus: (
    telegramId: string,
  ) => Promise<{ readonly hasSession: boolean; readonly updatedAt: string | null }>;
  readonly check: (
    telegramId: string,
    cc: string,
    input: { readonly url?: string; readonly proxy?: string; readonly fetch: typeof fetch },
  ) => Promise<unknown>;
};

export type MyntraSaveResult = {
  readonly saved: boolean;
  readonly message: string;
  readonly addressReady: boolean;
  readonly keys: readonly string[];
  readonly updatedAt: string;
};

function extractProxyUrl(proxy: string | undefined): string | undefined {
  if (!proxy) return undefined;
  const raw = proxy.trim();
  if (!raw) return undefined;
  if (raw.startsWith("http://") || raw.startsWith("https://") || raw.startsWith("socks")) {
    return raw;
  }
  if (raw.includes("@")) return `http://${raw}`;
  const parts = raw.split(":");
  if (parts.length === 2) return `http://${raw}`;
  if (parts.length === 4) {
    const [host, port, user, pass] = parts;
    return `http://${user}:${pass}@${host}:${port}`;
  }
  return `http://${raw}`;
}

export function createMyntraService(
  sessions: MyntraSessionRepository,
  checkouters: CheckouterService,
  fallbackPool?: FallbackProxyPool,
): MyntraService {
  const verify = async (
    cookie: string,
    proxy: string | undefined,
  ): Promise<MyntraVerifyResult> => {
    const explicitProxy = extractProxyUrl(proxy);
    const first = await verifyMyntraCookie(cookie, explicitProxy, fetch);
    if (first.ok || explicitProxy) {
      return first;
    }
    // Direct attempt failed (likely datacenter IP block). Try a couple of fallback proxies.
    for (let attempt = 0; attempt < 3; attempt += 1) {
      const candidate = fallbackPool?.pick();
      if (!candidate) break;
      const result = await verifyMyntraCookie(cookie, candidate.url, fetch);
      if (result.ok) {
        fallbackPool?.markSuccess(candidate);
        return result;
      }
      fallbackPool?.markFailed(candidate);
    }
    return first;
  };

  return {
    async saveSession(telegramId, cookie, proxy) {
      const raw = cookie.trim();
      if (!raw || !raw.includes("=")) {
        throw new AppError("BAD_REQUEST", "Cookie is required");
      }
      const trimmed = trimMyntraCookie(raw);
      if (!trimmed.cookie) {
        throw new AppError(
          "BAD_REQUEST",
          "No usable Myntra cookies found. Paste the full browser Cookie header.",
        );
      }
      // Not logged in unless we have at least one auth cookie. (_xsrf is kept when
      // present but is only needed for add-to-cart, not for the session check.)
      const hasAuth =
        trimmed.keys.includes("at") ||
        trimmed.keys.includes("user_session") ||
        trimmed.keys.includes("user_uuid") ||
        trimmed.keys.includes("uidx");
      if (!hasAuth) {
        return {
          saved: false,
          message:
            "Cookie is missing a login cookie (at / user_session). Copy the full Cookie header while logged in to myntra.com.",
          addressReady: false,
          keys: trimmed.keys,
          updatedAt: "",
        };
      }
      const verification = await verify(trimmed.cookie, proxy);
      if (!verification.ok) {
        return {
          saved: false,
          message: verification.message,
          addressReady: false,
          keys: trimmed.keys,
          updatedAt: "",
        };
      }
      const stored = await sessions.save(telegramId, trimmed.cookie);
      return {
        saved: true,
        message: verification.message,
        addressReady: verification.addressReady,
        keys: trimmed.keys,
        updatedAt: stored.updatedAt,
      };
    },

    async clearSession(telegramId) {
      return sessions.remove(telegramId);
    },

    async sessionStatus(telegramId) {
      const session = await sessions.get(telegramId);
      return { hasSession: session !== null, updatedAt: session?.updatedAt ?? null };
    },

    async check(telegramId, cc, input) {
      const session = await sessions.get(telegramId);
      if (!session) {
        throw new AppError("NOT_FOUND", "No Myntra session saved for this user");
      }
      return checkouters.check("myntra", cc, {
        url: input.url,
        cookie: session.cookie,
        proxy: input.proxy,
        fetch: input.fetch,
      });
    },
  };
}