import { Elysia } from "elysia";
import type { BotController } from "@/controllers/bot.controller";
import type { GateController } from "@/controllers/gate.controller";
import { botAuth } from "@/middleware/bot-auth";
import { createBotRoutes } from "@/routes/v1/bot.routes";
import { createGateRoutes } from "@/routes/v1/gate.routes";

export function createV1Routes(
  gateController: GateController,
  botController: BotController,
  botApiKey: string,
) {
  return new Elysia({ prefix: "/v1" })
    .use(createGateRoutes(gateController))
    .group("/bot", (app) => app.use(botAuth(botApiKey)).use(createBotRoutes(botController)));
}
