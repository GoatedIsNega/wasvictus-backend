import { AppError } from "@/core/errors";
import {
  refreshFlipkartCookie,
  requestFlipkartOtp,
  trimFlipkartCookie,
  verifyFlipkartCookie,
  verifyFlipkartOtp,
} from "@/integrations/checkouters/flipkart";
import type { FlipkartSessionRepository } from "@/repositories/flipkart-session.repository";
import type { CheckouterService } from "@/services/checkouter.service";

export type FlipkartSaveResult = {
  readonly saved: boolean;
  readonly message: string;
  readonly keys: readonly string[];
  readonly updatedAt: string;
};

export type FlipkartOtpStart = {
  readonly ok: boolean;
  readonly message: string;
};

export type FlipkartOtpVerify = {
  readonly saved: boolean;
  readonly message: string;
  readonly mobile?: string;
  readonly updatedAt?: string;
};

export type FlipkartService = {
  readonly saveSession: (telegramId: string, cookie: string) => Promise<FlipkartSaveResult>;
  readonly requestOtp: (telegramId: string, mobile: string) => Promise<FlipkartOtpStart>;
  readonly verifyOtp: (telegramId: string, otp: string) => Promise<FlipkartOtpVerify>;
  readonly clearSession: (telegramId: string) => Promise<boolean>;
  readonly sessionStatus: (
    telegramId: string,
  ) => Promise<{ readonly hasSession: boolean; readonly mobile: string | null; readonly updatedAt: string | null }>;
  readonly check: (
    telegramId: string,
    cc: string,
    input: { readonly url?: string; readonly proxy?: string; readonly fetch: typeof fetch },
  ) => Promise<unknown>;
};

function normalizeMobile(raw: string): string {
  const digits = raw.replace(/\D/g, "");
  if (digits.length === 12 && digits.startsWith("91")) return digits.slice(2);
  if (digits.length === 10) return digits;
  throw new AppError("BAD_REQUEST", "Enter a 10-digit Indian mobile number (e.g. 9876543210).");
}

export function createFlipkartService(
  sessions: FlipkartSessionRepository,
  checkouters: CheckouterService,
): FlipkartService {
  return {
    async saveSession(telegramId, cookie) {
      const raw = cookie.trim();
      if (!raw) throw new AppError("BAD_REQUEST", "Cookie is required");
      const trimmed = trimFlipkartCookie(raw);
      if (!trimmed.cookie) {
        throw new AppError("BAD_REQUEST", "No usable Flipkart cookies found. Paste the full browser Cookie header.");
      }
      const verification = await verifyFlipkartCookie(trimmed.cookie);
      if (!verification.ok) {
        return { saved: false, message: verification.message, keys: trimmed.keys, updatedAt: "" };
      }
      const stored = await sessions.save({
        telegramId,
        cookie: verification.cookie || trimmed.cookie,
        mobile: "",
      });
      return { saved: true, message: verification.message, keys: trimmed.keys, updatedAt: stored.updatedAt };
    },

    async requestOtp(telegramId, mobileInput) {
      const mobile = normalizeMobile(mobileInput);
      const result = await requestFlipkartOtp(telegramId, mobile);
      return { ok: result.ok, message: result.message };
    },

    async verifyOtp(telegramId, otpInput) {
      const otp = otpInput.replace(/\D/g, "");
      if (otp.length < 4 || otp.length > 8) {
        throw new AppError("BAD_REQUEST", "Enter the OTP sent to your mobile.");
      }
      const verified = await verifyFlipkartOtp(telegramId, otp);
      if (!verified.ok) {
        return { saved: false, message: verified.message };
      }
      const trimmed = trimFlipkartCookie(verified.cookie);
      const stored = await sessions.save({
        telegramId,
        cookie: trimmed.cookie || verified.cookie,
        mobile: verified.mobile,
      });
      return {
        saved: true,
        message: "Flipkart login successful. Session saved.",
        mobile: stored.mobile,
        updatedAt: stored.updatedAt,
      };
    },

    async clearSession(telegramId) {
      return sessions.remove(telegramId);
    },

    async sessionStatus(telegramId) {
      const session = await sessions.get(telegramId);
      return {
        hasSession: session !== null,
        mobile: session?.mobile ?? null,
        updatedAt: session?.updatedAt ?? null,
      };
    },

    async check(telegramId, cc, input) {
      const session = await sessions.get(telegramId);
      if (!session) {
        throw new AppError("NOT_FOUND", "No Flipkart session saved for this user");
      }
      const cookie = await refreshFlipkartCookie(session.cookie);
      return checkouters.check("flipkart", cc, {
        url: input.url,
        cookie,
        proxy: input.proxy,
        fetch: input.fetch,
      });
    },
  };
}