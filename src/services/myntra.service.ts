import { AppError } from "@/core/errors";
import type { MyntraSession, MyntraSessionRepository } from "@/repositories/myntra-session.repository";
import type { CheckouterService } from "@/services/checkouter.service";

export type MyntraService = {
  readonly saveSession: (telegramId: string, cookie: string) => Promise<MyntraSession>;
  readonly clearSession: (telegramId: string) => Promise<boolean>;
  readonly sessionStatus: (telegramId: string) => Promise<{ readonly hasSession: boolean; readonly updatedAt: string | null }>;
  readonly check: (
    telegramId: string,
    cc: string,
    input: { readonly url?: string; readonly proxy?: string; readonly fetch: typeof fetch },
  ) => Promise<unknown>;
};

function normalizeCookie(raw: string): string {
  const value = raw.trim();
  if (!value) {
    throw new AppError("BAD_REQUEST", "Cookie is required");
  }
  if (!value.includes("=")) {
    throw new AppError("BAD_REQUEST", "Invalid Myntra cookie string");
  }
  return value;
}

export function createMyntraService(
  sessions: MyntraSessionRepository,
  checkouters: CheckouterService,
): MyntraService {
  return {
    async saveSession(telegramId, cookie) {
      return sessions.save(telegramId, normalizeCookie(cookie));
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