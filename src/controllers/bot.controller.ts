import { AppError } from "@/core/errors";
import { ok } from "@/core/http";
import type { BatchService } from "@/services/batch.service";
import type { BotService } from "@/services/bot.service";
import type { GateService } from "@/services/gate.service";
import type { LeaderboardService } from "@/services/leaderboard.service";
import type { MyntraService } from "@/services/myntra.service";
import type { SwiggyService } from "@/services/swiggy.service";
import type { FlipkartService } from "@/services/flipkart.service";
import type { DailyRecorder } from "@/integrations/daily-recorder";
import type { GateStatus } from "@/models/gate";

export type BotController = {
  readonly register: (body: unknown) => Promise<Response>;
  readonly gates: () => Promise<Response>;
  readonly profile: (telegramId: string) => Promise<Response>;
  readonly plans: () => Response;
  readonly check: (body: unknown) => Promise<Response>;
  readonly streamBatch: (body: unknown) => Promise<Response>;
  readonly createBatch: (body: unknown) => Promise<Response>;
  readonly batchDetail: (telegramId: string, batchId: number) => Promise<Response>;
  readonly recentBatches: (telegramId: string, limit: number) => Promise<Response>;
  readonly proxies: (telegramId: string, limit: number) => Promise<Response>;
  readonly addProxy: (body: unknown) => Promise<Response>;
  readonly deleteProxy: (telegramId: string, proxyId: number) => Promise<Response>;
  readonly setProxyEnabled: (body: unknown) => Promise<Response>;
  readonly clearProxies: (body: unknown) => Promise<Response>;
  readonly activeProxy: (telegramId: string) => Promise<Response>;
  readonly recheckProxies: (body: unknown) => Promise<Response>;
  readonly redeem: (body: unknown) => Promise<Response>;
  readonly createRedeemCode: (body: unknown) => Promise<Response>;
  readonly listRedeemCodes: (limit: number) => Promise<Response>;
  readonly deleteRedeemCode: (code: string) => Promise<Response>;
  readonly leaderboard: (scope: string, limit: number) => Promise<Response>;
  readonly dailyWinner: () => Promise<Response>;
  readonly adminStats: () => Promise<Response>;
  readonly setBanned: (body: unknown) => Promise<Response>;
  readonly broadcastTargets: () => Promise<Response>;
  readonly myntraSaveSession: (body: unknown) => Promise<Response>;
  readonly myntraSessionStatus: (telegramId: string) => Promise<Response>;
  readonly myntraClearSession: (body: unknown) => Promise<Response>;
  readonly myntraCheck: (body: unknown) => Promise<Response>;
  readonly swiggySaveSession: (body: unknown) => Promise<Response>;
  readonly swiggyRequestOtp: (body: unknown) => Promise<Response>;
  readonly swiggyVerifyOtp: (body: unknown) => Promise<Response>;
  readonly swiggySessionStatus: (telegramId: string) => Promise<Response>;
  readonly swiggyClearSession: (body: unknown) => Promise<Response>;
  readonly flipkartSaveSession: (body: unknown) => Promise<Response>;
  readonly flipkartRequestOtp: (body: unknown) => Promise<Response>;
  readonly flipkartVerifyOtp: (body: unknown) => Promise<Response>;
  readonly flipkartSessionStatus: (telegramId: string) => Promise<Response>;
  readonly flipkartClearSession: (body: unknown) => Promise<Response>;
  readonly flipkartCheck: (body: unknown) => Promise<Response>;
};

function asRecord(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new AppError("BAD_REQUEST", "Expected a JSON object body");
  }
  return value as Record<string, unknown>;
}

function requireString(record: Record<string, unknown>, key: string): string {
  const value = record[key];
  if (typeof value !== "string" || !value.trim()) {
    throw new AppError("BAD_REQUEST", `${key} is required`);
  }
  return value.trim();
}

function optionalString(record: Record<string, unknown>, key: string): string | undefined {
  const value = record[key];
  if (value === undefined || value === null) {
    return undefined;
  }
  if (typeof value !== "string") {
    throw new AppError("BAD_REQUEST", `${key} must be a string`);
  }
  const trimmed = value.trim();
  return trimmed ? trimmed : undefined;
}

function requireNumber(record: Record<string, unknown>, key: string): number {
  const value = record[key];
  if (typeof value !== "number" || !Number.isFinite(value)) {
    throw new AppError("BAD_REQUEST", `${key} must be a number`);
  }
  return value;
}

function requireStringArray(record: Record<string, unknown>, key: string): string[] {
  const value = record[key];
  if (!Array.isArray(value) || value.some((item) => typeof item !== "string")) {
    throw new AppError("BAD_REQUEST", `${key} must be an array of strings`);
  }
  return value as string[];
}

function statusOf(result: unknown): GateStatus {
  if (typeof result === "object" && result !== null) {
    const status = (result as Record<string, unknown>).status;
    if (status === "charged" || status === "approved" || status === "declined" || status === "error") {
      return status;
    }
  }
  return "error";
}

export function createBotController(
  service: BotService,
  batches: BatchService,
  leaderboards: LeaderboardService,
  gates: GateService,
  myntra: MyntraService,
  swiggy: SwiggyService,
  flipkart: FlipkartService,
  recorder: DailyRecorder,
): BotController {
  return {
    async gates() {
      return ok(await gates.listGates());
    },

    async register(body) {
      const record = asRecord(body);
      const profile = await service.register({
        telegramId: requireString(record, "telegramId"),
        username: optionalString(record, "username"),
        firstName: optionalString(record, "firstName"),
        lastName: optionalString(record, "lastName"),
        photoUrl: optionalString(record, "photoUrl"),
      });
      return ok(profile);
    },

    async profile(telegramId) {
      return ok(await service.profile(telegramId));
    },

    plans() {
      return ok(service.plans());
    },

    async check(body) {
      const record = asRecord(body);
      const telegramId = requireString(record, "telegramId");
      await service.profile(telegramId);
      const proxy = optionalString(record, "proxy") ?? (await service.activeProxy(telegramId));
      const result = await gates.check(
        requireString(record, "gateId"),
        requireString(record, "card"),
        proxy ?? undefined,
      );
      recorder.record({ telegramId, status: result.status });
      return ok(result);
    },

    async streamBatch(body) {
      const record = asRecord(body);
      const telegramId = requireString(record, "telegramId");
      const gateId = requireString(record, "gateId");
      const cards = requireStringArray(record, "cards");
      const proxy = optionalString(record, "proxy") ?? (await service.activeProxy(telegramId));

      const encoder = new TextEncoder();
      const stream = new ReadableStream<Uint8Array>({
        start(controller) {
          let closed = false;
          const finish = () => {
            if (closed) return;
            closed = true;
            try {
              controller.close();
            } catch {
              void 0;
            }
          };
          const send = (progress: unknown) => {
            if (closed) return;
            try {
              controller.enqueue(encoder.encode(`${JSON.stringify(progress)}\n`));
            } catch {
              closed = true;
            }
          };
          void batches
            .stream(telegramId, { gateId, proxy: proxy ?? undefined, cards }, send)
            .then(finish)
            .catch((error: unknown) => {
              const message = error instanceof Error ? error.message : "BATCH_FAILED";
              send({ error: message });
              finish();
            });
        },
      });

      return new Response(stream, {
        headers: {
          "content-type": "application/x-ndjson",
          "cache-control": "no-store",
        },
      });
    },

    async createBatch(body) {
      const record = asRecord(body);
      const telegramId = requireString(record, "telegramId");
      const batch = await batches.create(telegramId, {
        gateId: requireString(record, "gateId"),
        site: optionalString(record, "site"),
        proxy: optionalString(record, "proxy") ?? (await service.activeProxy(telegramId)) ?? undefined,
        cards: requireStringArray(record, "cards"),
      });
      return ok(batch, 202);
    },

    async batchDetail(telegramId, batchId) {
      return ok(await batches.detail(telegramId, batchId));
    },

    async recentBatches(telegramId, limit) {
      return ok(await batches.recent(telegramId, limit));
    },

    async proxies(telegramId, limit) {
      return ok(await service.proxies(telegramId, limit));
    },

    async addProxy(body) {
      const record = asRecord(body);
      const proxy = await service.addProxy(requireString(record, "telegramId"), {
        label: optionalString(record, "label"),
        host: requireString(record, "host"),
        port: requireNumber(record, "port"),
        username: optionalString(record, "username"),
        password: optionalString(record, "password"),
        type: optionalString(record, "type") ?? "http",
      });
      return ok(proxy, 201);
    },

    async deleteProxy(telegramId, proxyId) {
      const deleted = await service.deleteProxy(telegramId, proxyId);
      if (!deleted) {
        throw new AppError("NOT_FOUND", `Proxy ${proxyId} not found`);
      }
      return ok({ deleted: true });
    },

    async setProxyEnabled(body) {
      const record = asRecord(body);
      const enabled = record.enabled;
      if (typeof enabled !== "boolean") {
        throw new AppError("BAD_REQUEST", "enabled must be a boolean");
      }
      const updated = await service.setProxyEnabled(requireString(record, "telegramId"), enabled);
      return ok({ enabled, updated });
    },

    async clearProxies(body) {
      const record = asRecord(body);
      const removed = await service.clearProxies(requireString(record, "telegramId"));
      return ok({ removed });
    },

    async activeProxy(telegramId) {
      return ok({ proxy: await service.activeProxy(telegramId) });
    },

    async recheckProxies(body) {
      const record = asRecord(body);
      const telegramId = requireString(record, "telegramId");
      const proxyId = record.proxyId;
      if (proxyId !== undefined && (typeof proxyId !== "number" || !Number.isFinite(proxyId))) {
        throw new AppError("BAD_REQUEST", "proxyId must be a number");
      }
      const proxies = await service.recheckProxies(
        telegramId,
        proxyId === undefined ? undefined : Number(proxyId),
      );
      return ok(proxies);
    },

    async redeem(body) {
      const record = asRecord(body);
      return ok(
        await service.redeem(requireString(record, "telegramId"), requireString(record, "code")),
      );
    },

    async createRedeemCode(body) {
      const record = asRecord(body);
      const created = await service.generateRedeemCode({
        plan: requireString(record, "plan"),
        days: requireNumber(record, "days"),
        maxUses: record.maxUses === undefined ? 1 : requireNumber(record, "maxUses"),
      });
      return ok(created, 201);
    },

    async listRedeemCodes(limit) {
      return ok(await service.listRedeemCodes(limit));
    },

    async deleteRedeemCode(code) {
      const result = await service.deleteRedeemCode(code);
      if (!result.deleted) {
        throw new AppError("NOT_FOUND", `Redeem code ${code} not found`);
      }
      return ok(result);
    },

    async leaderboard(scope, limit) {
      if (scope === "daily") {
        return ok(await leaderboards.daily(limit));
      }
      if (scope === "all" || scope === "alltime") {
        return ok(await leaderboards.allTime(limit));
      }
      throw new AppError("BAD_REQUEST", "scope must be all or daily");
    },

    async dailyWinner() {
      return ok(await leaderboards.dailyWinner());
    },

    async adminStats() {
      return ok(await service.adminStats());
    },

    async setBanned(body) {
      const record = asRecord(body);
      const banned = record.banned;
      if (typeof banned !== "boolean") {
        throw new AppError("BAD_REQUEST", "banned must be a boolean");
      }
      const updated = await service.setBanned(requireString(record, "telegramId"), banned);
      if (!updated) {
        throw new AppError("NOT_FOUND", "User is not registered");
      }
      return ok({ telegramId: record.telegramId, banned });
    },

    async broadcastTargets() {
      return ok(await service.allTelegramIds());
    },

    async myntraSaveSession(body) {
      const record = asRecord(body);
      const telegramId = requireString(record, "telegramId");
      const cookie = requireString(record, "cookie");
      const result = await myntra.saveSession(telegramId, cookie, optionalString(record, "proxy"));
      return ok(result);
    },

    async myntraSessionStatus(telegramId) {
      return ok(await myntra.sessionStatus(telegramId));
    },

    async myntraClearSession(body) {
      const record = asRecord(body);
      const cleared = await myntra.clearSession(requireString(record, "telegramId"));
      return ok({ cleared });
    },

    async myntraCheck(body) {
      const record = asRecord(body);
      const telegramId = requireString(record, "telegramId");
      const result = await myntra.check(telegramId, requireString(record, "cc"), {
        url: optionalString(record, "url"),
        proxy: optionalString(record, "proxy"),
        fetch,
      });
      recorder.record({ telegramId, status: statusOf(result) });
      return ok(result);
    },

    async swiggySaveSession(body) {
      const record = asRecord(body);
      const telegramId = requireString(record, "telegramId");
      const cookie = requireString(record, "cookie");
      const result = await swiggy.saveSession(telegramId, cookie, optionalString(record, "proxy"));
      return ok(result);
    },

    async swiggyRequestOtp(body) {
      const record = asRecord(body);
      const result = await swiggy.requestOtp(
        requireString(record, "telegramId"),
        requireString(record, "mobile"),
        optionalString(record, "proxy"),
      );
      return ok(result);
    },

    async swiggyVerifyOtp(body) {
      const record = asRecord(body);
      const result = await swiggy.verifyOtp(
        requireString(record, "telegramId"),
        requireString(record, "otp"),
        optionalString(record, "proxy"),
      );
      return ok(result);
    },

    async swiggySessionStatus(telegramId) {
      return ok(await swiggy.sessionStatus(telegramId));
    },

    async swiggyClearSession(body) {
      const record = asRecord(body);
      const cleared = await swiggy.clearSession(requireString(record, "telegramId"));
      return ok({ cleared });
    },

    async flipkartSaveSession(body) {
      const record = asRecord(body);
      const telegramId = requireString(record, "telegramId");
      const cookie = requireString(record, "cookie");
      const result = await flipkart.saveSession(telegramId, cookie);
      return ok(result);
    },

    async flipkartRequestOtp(body) {
      const record = asRecord(body);
      const result = await flipkart.requestOtp(
        requireString(record, "telegramId"),
        requireString(record, "mobile"),
      );
      return ok(result);
    },

    async flipkartVerifyOtp(body) {
      const record = asRecord(body);
      const result = await flipkart.verifyOtp(
        requireString(record, "telegramId"),
        requireString(record, "otp"),
      );
      return ok(result);
    },

    async flipkartSessionStatus(telegramId) {
      return ok(await flipkart.sessionStatus(telegramId));
    },

    async flipkartClearSession(body) {
      const record = asRecord(body);
      const cleared = await flipkart.clearSession(requireString(record, "telegramId"));
      return ok({ cleared });
    },

    async flipkartCheck(body) {
      const record = asRecord(body);
      const telegramId = requireString(record, "telegramId");
      const result = await flipkart.check(telegramId, requireString(record, "cc"), {
        url: optionalString(record, "url"),
        proxy: optionalString(record, "proxy"),
        fetch,
      });
      recorder.record({ telegramId, status: statusOf(result) });
      return ok(result);
    },
  };
}
