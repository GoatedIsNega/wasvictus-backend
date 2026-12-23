import { AppError } from "@/core/errors";
import type { ProxyChecker } from "@/integrations/proxy-check";
import type {
  AddProxyInput,
  NewRedeemCodeInput,
  RedeemCode,
  RedeemOutcome,
  UserProxy,
} from "@/models/account";
import pLimit from "p-limit";
import type { BotProfile, BotUser, RegisterUserInput } from "@/models/bot-user";
import type { Plan } from "@/models/subscription";
import { findPlan, plans } from "@/models/subscription";
import type { AccountRepository } from "@/repositories/account.repository";
import type { UserRepository } from "@/repositories/user.repository";

export type AdminStats = {
  readonly totalUsers: number;
  readonly paidUsers: number;
  readonly totalHits: number;
  readonly totalChecks: number;
};

export type BotService = {
  readonly register: (input: RegisterUserInput) => Promise<BotProfile>;
  readonly profile: (telegramId: string) => Promise<BotProfile>;
  readonly plans: () => readonly Plan[];
  readonly proxies: (telegramId: string, limit: number) => Promise<readonly UserProxy[]>;
  readonly addProxy: (telegramId: string, input: Omit<AddProxyInput, "userId">) => Promise<UserProxy>;
  readonly deleteProxy: (telegramId: string, proxyId: number) => Promise<boolean>;
  readonly setProxyEnabled: (telegramId: string, enabled: boolean) => Promise<number>;
  readonly clearProxies: (telegramId: string) => Promise<number>;
  readonly activeProxy: (telegramId: string) => Promise<string | null>;
  readonly recheckProxies: (
    telegramId: string,
    proxyId?: number,
  ) => Promise<readonly UserProxy[]>;
  readonly redeem: (telegramId: string, code: string) => Promise<RedeemOutcome>;
  readonly generateRedeemCode: (input: NewRedeemCodeInput) => Promise<RedeemCode>;
  readonly listRedeemCodes: (limit: number) => Promise<readonly RedeemCode[]>;
  readonly deleteRedeemCode: (code: string) => Promise<{ readonly deleted: boolean; readonly expiredUsers: number }>;
  readonly adminStats: () => Promise<AdminStats>;
  readonly setBanned: (telegramId: string, banned: boolean) => Promise<boolean>;
  readonly allTelegramIds: () => Promise<readonly string[]>;
};

const codePrefix = "WASVICTUS";
const codeAlphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789";

function randomBlock(length: number): string {
  let block = "";
  for (let index = 0; index < length; index += 1) {
    block += codeAlphabet[Math.floor(Math.random() * codeAlphabet.length)];
  }
  return block;
}

function generateCode(): string {
  return `${codePrefix}-${randomBlock(4)}-${randomBlock(4)}-${randomBlock(4)}`;
}

export function createBotService(
  users: UserRepository,
  accounts: AccountRepository,
  proxyChecker: ProxyChecker,
  proxyConcurrency = 8,
): BotService {
  const activeProxyCache = new Map<string, { url: string | null; expiresAt: number }>();
  const activeProxyTtlMs = 3000;

  const invalidateActiveProxy = (telegramId: string): void => {
    activeProxyCache.delete(telegramId);
  };

  const requireUser = async (telegramId: string): Promise<BotUser> => {
    const user = await users.findByTelegramId(telegramId);
    if (!user) {
      throw new AppError("NOT_FOUND", "User is not registered");
    }
    if (!user.isActive) {
      throw new AppError("FORBIDDEN", "User is disabled");
    }
    return user;
  };

  return {
    async register(input) {
      return users.register(input);
    },

    async profile(telegramId) {
      const profile = await users.profile(telegramId);
      if (!profile) {
        throw new AppError("NOT_FOUND", "User is not registered");
      }
      if (!profile.user.isActive) {
        throw new AppError("FORBIDDEN", "User is disabled");
      }
      void users.touch(profile.user.id).catch(() => undefined);
      return profile;
    },

    plans() {
      return plans;
    },

    async proxies(telegramId, limit) {
      const user = await requireUser(telegramId);
      return accounts.listProxies(user.id, limit);
    },

    async addProxy(telegramId, input) {
      const user = await requireUser(telegramId);
      invalidateActiveProxy(telegramId);
      const saved = await accounts.addProxy({ ...input, userId: user.id });
      const result = await proxyChecker.check(saved.url);
      const status = result.ok ? "valid" : "disabled";
      await accounts.updateProxyResult(
        user.id,
        saved.id,
        status,
        result.latencyMs,
        result.ok ? result.ip : "",
      );
      return { ...saved, status };
    },

    async deleteProxy(telegramId, proxyId) {
      const user = await requireUser(telegramId);
      invalidateActiveProxy(telegramId);
      return accounts.deleteProxy(user.id, proxyId);
    },

    async setProxyEnabled(telegramId, enabled) {
      const user = await requireUser(telegramId);
      invalidateActiveProxy(telegramId);
      return accounts.setProxiesStatus(user.id, enabled ? "valid" : "disabled");
    },

    async clearProxies(telegramId) {
      const user = await requireUser(telegramId);
      invalidateActiveProxy(telegramId);
      return accounts.deleteAllProxies(user.id);
    },

    async activeProxy(telegramId) {
      const cached = activeProxyCache.get(telegramId);
      if (cached && cached.expiresAt > Date.now()) {
        return cached.url;
      }
      invalidateActiveProxy(telegramId);
      const user = await requireUser(telegramId);
      const saved = await accounts.listProxies(user.id, 100);
      const live = saved.find((proxy) => proxy.status === "valid");
      const url = live ? live.url : null;
      activeProxyCache.set(telegramId, { url, expiresAt: Date.now() + activeProxyTtlMs });
      return url;
    },

    async recheckProxies(telegramId, proxyId) {
      const user = await requireUser(telegramId);
      const saved = await accounts.listProxies(user.id, 100);
      const targets =
        proxyId === undefined ? saved : saved.filter((proxy) => proxy.id === proxyId);
      const limit = pLimit(proxyConcurrency);
      await Promise.all(
        targets.map((proxy) =>
          limit(async () => {
            const result = await proxyChecker.check(proxy.url);
            const status = result.ok ? "valid" : "disabled";
            await accounts.updateProxyResult(
              user.id,
              proxy.id,
              status,
              result.latencyMs,
              result.ok ? result.ip : "",
            );
          }),
        ),
      );
      return accounts.listProxies(user.id, 100);
    },

    async redeem(telegramId, code) {
      const user = await requireUser(telegramId);
      return accounts.redeem(user.id, code.trim());
    },

    async generateRedeemCode(input) {
      if (!findPlan(input.plan)) {
        throw new AppError("BAD_REQUEST", `Unknown plan ${input.plan}`);
      }
      if (input.days < 1) {
        throw new AppError("BAD_REQUEST", "days must be at least 1");
      }
      if (input.maxUses < 1) {
        throw new AppError("BAD_REQUEST", "maxUses must be at least 1");
      }
      return accounts.createRedeemCode({ ...input, code: generateCode() });
    },

    async listRedeemCodes(limit) {
      return accounts.listRedeemCodes(limit);
    },

    async deleteRedeemCode(code) {
      return accounts.deleteRedeemCode(code);
    },

    async adminStats() {
      const [totalUsers, paidUsers, totals] = await Promise.all([
        users.countAll(),
        users.countActivePaid(),
        users.totals(),
      ]);
      return {
        totalUsers,
        paidUsers,
        totalHits: totals.totalHits,
        totalChecks: totals.totalChecks,
      };
    },

    async setBanned(telegramId, banned) {
      return users.setBanned(telegramId, banned);
    },

    async allTelegramIds() {
      return users.allTelegramIds();
    },
  };
}
