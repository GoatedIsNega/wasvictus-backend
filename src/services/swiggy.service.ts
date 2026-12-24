import { AppError } from "@/core/errors";
import { SwiggyClient, trimSwiggyCookie, verifySwiggyCookie } from "@/integrations/checkouters/swiggy";
import type { SwiggySessionRepository } from "@/repositories/swiggy-session.repository";

export type SwiggySaveResult = {
  readonly saved: boolean;
  readonly message: string;
  readonly restaurantReady: boolean;
  readonly keys: readonly string[];
  readonly updatedAt: string;
};

export type SwiggyOtpStartResult = {
  readonly ok: boolean;
  readonly message: string;
};

export type SwiggyOtpVerifyResult = {
  readonly saved: boolean;
  readonly message: string;
  readonly mobile?: string;
  readonly updatedAt?: string;
};

export type SwiggyService = {
  readonly saveSession: (
    telegramId: string,
    cookie: string,
    proxy?: string,
  ) => Promise<SwiggySaveResult>;
  readonly requestOtp: (
    telegramId: string,
    mobile: string,
    proxy?: string,
  ) => Promise<SwiggyOtpStartResult>;
  readonly verifyOtp: (
    telegramId: string,
    otp: string,
    proxy?: string,
  ) => Promise<SwiggyOtpVerifyResult>;
  readonly clearSession: (telegramId: string) => Promise<boolean>;
  readonly sessionStatus: (
    telegramId: string,
  ) => Promise<{ readonly hasSession: boolean; readonly mobile: string | null; readonly updatedAt: string | null }>;
};

type PendingLogin = {
  readonly mobile: string;
  readonly csrf: string;
  readonly client: SwiggyClient;
  readonly createdAt: number;
};

const pendingTtlMs = 10 * 60 * 1000;

function normalizeMobile(raw: string): string {
  const digits = raw.replace(/\D/g, "");
  if (digits.length === 12 && digits.startsWith("91")) return digits.slice(2);
  if (digits.length === 10) return digits;
  throw new AppError("BAD_REQUEST", "Enter a 10-digit Indian mobile number (e.g. 8473959399).");
}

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

export function createSwiggyService(sessions: SwiggySessionRepository): SwiggyService {
  const pending = new Map<string, PendingLogin>();

  const prune = (): void => {
    const now = Date.now();
    for (const [key, entry] of pending) {
      if (now - entry.createdAt > pendingTtlMs) pending.delete(key);
    }
  };

  return {
    async saveSession(telegramId, cookie, proxy) {
      void proxy;
      const raw = cookie.trim();
      if (!raw) {
        throw new AppError("BAD_REQUEST", "Cookie is required");
      }
      const trimmed = trimSwiggyCookie(raw);
      if (!trimmed.cookie) {
        throw new AppError(
          "BAD_REQUEST",
          "No usable Swiggy cookies found. Paste the full browser Cookie header.",
        );
      }
      const hasAuth = trimmed.keys.includes("_is_logged_in") &&
        (trimmed.keys.includes("tid") || trimmed.keys.includes("token") || trimmed.keys.includes("_cid"));
      if (!hasAuth) {
        return {
          saved: false,
          message:
            "Cookie is missing Swiggy login cookies (_is_logged_in + tid/token). Copy the full Cookie header while logged in to swiggy.com.",
          restaurantReady: false,
          keys: trimmed.keys,
          updatedAt: "",
        };
      }
      const verification = await verifySwiggyCookie(trimmed.cookie);
      if (!verification.ok) {
        return {
          saved: false,
          message: verification.message,
          restaurantReady: false,
          keys: trimmed.keys,
          updatedAt: "",
        };
      }
      const stored = await sessions.save({
        telegramId,
        cookie: trimmed.cookie,
        mobile: "",
        csrf: "",
        deviceId: "",
      });
      return {
        saved: true,
        message: verification.message,
        restaurantReady: verification.restaurantReady,
        keys: trimmed.keys,
        updatedAt: stored.updatedAt,
      };
    },
    async requestOtp(telegramId, mobileInput, proxy) {
      const mobile = normalizeMobile(mobileInput);
      const client = new SwiggyClient(extractProxyUrl(proxy));
      const result = await client.requestOtp(mobile);
      if (!result.ok) {
        return { ok: false, message: result.message };
      }
      prune();
      pending.set(telegramId, {
        mobile,
        csrf: result.csrf,
        client,
        createdAt: Date.now(),
      });
      return { ok: true, message: result.message || "OTP sent" };
    },

    async verifyOtp(telegramId, otpInput, proxy) {
      prune();
      const otp = otpInput.replace(/\D/g, "");
      if (otp.length < 4 || otp.length > 6) {
        throw new AppError("BAD_REQUEST", "Enter the OTP sent to your mobile.");
      }
      const entry = pending.get(telegramId);
      if (!entry) {
        return { saved: false, message: "No pending Swiggy login. Run the login command first." };
      }
      const client = proxy ? new SwiggyClient(extractProxyUrl(proxy)) : entry.client;
      const verified = await client.verifyOtp(otp, entry.csrf);
      if (!verified.ok || !verified.session) {
        return { saved: false, message: verified.message };
      }
      pending.delete(telegramId);
      const stored = await sessions.save({
        telegramId,
        cookie: verified.session.cookie,
        mobile: verified.session.mobile || entry.mobile,
        csrf: verified.session.csrf,
        deviceId: verified.session.deviceId,
      });
      return {
        saved: true,
        message: "Swiggy login successful. Session saved.",
        mobile: stored.mobile,
        updatedAt: stored.updatedAt,
      };
    },

    async clearSession(telegramId) {
      pending.delete(telegramId);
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
  };
}