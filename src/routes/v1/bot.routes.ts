import { Elysia, t } from "elysia";
import type { BotController } from "@/controllers/bot.controller";

const telegramId = t.String({ minLength: 1 });

export function createBotRoutes(controller: BotController) {
  return new Elysia({ name: "bot-routes" })
    .get("/gates", () => controller.gates())
    .post("/register", ({ body }) => controller.register(body), {
      body: t.Object({
        telegramId,
        username: t.Optional(t.Nullable(t.String())),
        firstName: t.Optional(t.Nullable(t.String())),
        lastName: t.Optional(t.Nullable(t.String())),
        photoUrl: t.Optional(t.Nullable(t.String())),
      }),
    })
    .get("/profile/:telegramId", ({ params }) => controller.profile(params.telegramId))
    .get("/plans", () => controller.plans())
    .post("/check", ({ body }) => controller.check(body), {
      body: t.Object({
        telegramId,
        gateId: t.String({ minLength: 1 }),
        card: t.String({ minLength: 1 }),
        proxy: t.Optional(t.Nullable(t.String())),
      }),
    })
    .post("/batch/stream", ({ body }) => controller.streamBatch(body), {
      body: t.Object({
        telegramId,
        gateId: t.String({ minLength: 1 }),
        proxy: t.Optional(t.Nullable(t.String())),
        cards: t.Array(t.String({ minLength: 1 }), { minItems: 1, maxItems: 10000 }),
      }),
    })
    .post("/batches", ({ body }) => controller.createBatch(body), {
      body: t.Object({
        telegramId,
        gateId: t.String({ minLength: 1 }),
        site: t.Optional(t.Nullable(t.String())),
        proxy: t.Optional(t.Nullable(t.String())),
        cards: t.Array(t.String({ minLength: 1 }), { minItems: 1, maxItems: 10000 }),
      }),
    })
    .get("/batches/:batchId", ({ params, query }) =>
      controller.batchDetail(query.telegramId, Number(params.batchId)),
    {
      query: t.Object({ telegramId }),
    })
    .get("/batches", ({ query }) => controller.recentBatches(query.telegramId, query.limit ?? 10), {
      query: t.Object({
        telegramId,
        limit: t.Optional(t.Numeric({ minimum: 1, maximum: 50, default: 10 })),
      }),
    })
    .get("/proxies", ({ query }) => controller.proxies(query.telegramId, query.limit ?? 20), {
      query: t.Object({
        telegramId,
        limit: t.Optional(t.Numeric({ minimum: 1, maximum: 100, default: 20 })),
      }),
    })
    .post("/proxies", ({ body }) => controller.addProxy(body), {
      body: t.Object({
        telegramId,
        label: t.Optional(t.Nullable(t.String())),
        host: t.String({ minLength: 1 }),
        port: t.Numeric({ minimum: 1, maximum: 65535 }),
        username: t.Optional(t.Nullable(t.String())),
        password: t.Optional(t.Nullable(t.String())),
        type: t.Optional(t.Nullable(t.String())),
      }),
    })
    .delete("/proxies/:proxyId", ({ params, query }) =>
      controller.deleteProxy(query.telegramId, Number(params.proxyId)),
    {
      query: t.Object({ telegramId }),
    })
    .post("/proxies/enabled", ({ body }) => controller.setProxyEnabled(body), {
      body: t.Object({ telegramId, enabled: t.Boolean() }),
    })
    .post("/proxies/clear", ({ body }) => controller.clearProxies(body), {
      body: t.Object({ telegramId }),
    })
    .get("/proxies/active", ({ query }) => controller.activeProxy(query.telegramId), {
      query: t.Object({ telegramId }),
    })
    .post("/proxies/recheck", ({ body }) => controller.recheckProxies(body), {
      body: t.Object({
        telegramId,
        proxyId: t.Optional(t.Numeric({ minimum: 1 })),
      }),
    })
    .post("/redeem", ({ body }) => controller.redeem(body), {
      body: t.Object({ telegramId, code: t.String({ minLength: 1 }) }),
    })
    .post("/redeem-codes", ({ body }) => controller.createRedeemCode(body), {
      body: t.Object({
        plan: t.String({ minLength: 1 }),
        days: t.Numeric({ minimum: 1, maximum: 3650 }),
        maxUses: t.Optional(t.Numeric({ minimum: 1, maximum: 1000000 })),
      }),
    })
    .get("/redeem-codes", ({ query }) => controller.listRedeemCodes(query.limit ?? 20), {
      query: t.Object({
        limit: t.Optional(t.Numeric({ minimum: 1, maximum: 200, default: 20 })),
      }),
    })
    .delete("/redeem-codes/:code", ({ params }) => controller.deleteRedeemCode(params.code))
    .get("/leaderboard", ({ query }) => controller.leaderboard(query.scope ?? "all", query.limit ?? 10), {
      query: t.Object({
        scope: t.Optional(t.String({ default: "all" })),
        limit: t.Optional(t.Numeric({ minimum: 1, maximum: 10, default: 10 })),
      }),
    })
    .get("/leaderboard/daily-winner", () => controller.dailyWinner())
    .get("/admin/stats", () => controller.adminStats())
    .post("/admin/ban", ({ body }) => controller.setBanned(body), {
      body: t.Object({ telegramId, banned: t.Boolean() }),
    })
    .get("/admin/broadcast-targets", () => controller.broadcastTargets())
    .post("/myntra/session", ({ body }) => controller.myntraSaveSession(body), {
      body: t.Object({
        telegramId,
        cookie: t.String({ minLength: 1 }),
        proxy: t.Optional(t.Nullable(t.String())),
      }),
    })
    .get("/myntra/session", ({ query }) => controller.myntraSessionStatus(query.telegramId), {
      query: t.Object({ telegramId }),
    })
    .delete("/myntra/session", ({ query }) => controller.myntraClearSession({ telegramId: query.telegramId }), {
      query: t.Object({ telegramId }),
    })
    .post("/myntra/check", ({ body }) => controller.myntraCheck(body), {
      body: t.Object({
        telegramId,
        cc: t.String({ minLength: 1 }),
        url: t.String({ minLength: 1 }),
        proxy: t.Optional(t.Nullable(t.String())),
      }),
    })
    .post("/swiggy/session", ({ body }) => controller.swiggySaveSession(body), {
      body: t.Object({
        telegramId,
        cookie: t.String({ minLength: 1 }),
        proxy: t.Optional(t.Nullable(t.String())),
      }),
    })
    .post("/swiggy/login", ({ body }) => controller.swiggyRequestOtp(body), {
      body: t.Object({
        telegramId,
        mobile: t.String({ minLength: 1 }),
        proxy: t.Optional(t.Nullable(t.String())),
      }),
    })
    .post("/swiggy/otp", ({ body }) => controller.swiggyVerifyOtp(body), {
      body: t.Object({
        telegramId,
        otp: t.String({ minLength: 1 }),
        proxy: t.Optional(t.Nullable(t.String())),
      }),
    })
    .get("/swiggy/session", ({ query }) => controller.swiggySessionStatus(query.telegramId), {
      query: t.Object({ telegramId }),
    })
    .delete("/swiggy/session", ({ query }) =>
      controller.swiggyClearSession({ telegramId: query.telegramId }),
    {
      query: t.Object({ telegramId }),
    })
    .post("/flipkart/session", ({ body }) => controller.flipkartSaveSession(body), {
      body: t.Object({ telegramId, cookie: t.String({ minLength: 1 }) }),
    })
    .post("/flipkart/login", ({ body }) => controller.flipkartRequestOtp(body), {
      body: t.Object({ telegramId, mobile: t.String({ minLength: 1 }) }),
    })
    .post("/flipkart/otp", ({ body }) => controller.flipkartVerifyOtp(body), {
      body: t.Object({ telegramId, otp: t.String({ minLength: 1 }) }),
    })
    .get("/flipkart/session", ({ query }) => controller.flipkartSessionStatus(query.telegramId), {
      query: t.Object({ telegramId }),
    })
    .delete("/flipkart/session", ({ query }) =>
      controller.flipkartClearSession({ telegramId: query.telegramId }),
    {
      query: t.Object({ telegramId }),
    })
    .post("/flipkart/check", ({ body }) => controller.flipkartCheck(body), {
      body: t.Object({
        telegramId,
        cc: t.String({ minLength: 1 }),
        url: t.String({ minLength: 1 }),
        proxy: t.Optional(t.Nullable(t.String())),
      }),
    });
}
