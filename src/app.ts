import { Elysia } from "elysia";
import type { AppConfig } from "@/config";
import { createBotController } from "@/controllers/bot.controller";
import { createCheckouterController } from "@/controllers/checkouter.controller";
import { createGateController } from "@/controllers/gate.controller";
import { createDatabase } from "@/core/database";
import { createLogger } from "@/core/logger";
import { errorHandler } from "@/middleware/error-handler";
import { requestLogger } from "@/middleware/request-logger";
import { createAccountRepository } from "@/repositories/account.repository";
import { createBatchRepository } from "@/repositories/batch.repository";
import { createGateRepository } from "@/repositories/gate.repository";
import { createGateResponseRepository } from "@/repositories/gate-response.repository";
import { createBinLookup } from "@/integrations/bin-lookup";
import { createProxyChecker } from "@/integrations/proxy-check";
import { createHitNotifier } from "@/integrations/hit-notifier";
import { createDailyRecorder } from "@/integrations/daily-recorder";
import { createFallbackProxyPool } from "@/integrations/fallback-proxy";
import { createLeaderboardRepository } from "@/repositories/leaderboard.repository";
import { createFlipkartSessionRepository } from "@/repositories/flipkart-session.repository";
import { createMyntraSessionRepository } from "@/repositories/myntra-session.repository";
import { createSwiggySessionRepository } from "@/repositories/swiggy-session.repository";
import { createSubscriptionRepository } from "@/repositories/subscription.repository";
import { createUserRepository } from "@/repositories/user.repository";
import { createHealthRoutes } from "@/routes/health.routes";
import { createV1Routes } from "@/routes/v1";
import { createBatchService } from "@/services/batch.service";
import { createBotService } from "@/services/bot.service";
import { createCheckouterService } from "@/services/checkouter.service";
import { createGateService } from "@/services/gate.service";
import { createLeaderboardService } from "@/services/leaderboard.service";
import { createFlipkartService } from "@/services/flipkart.service";
import { createMyntraService } from "@/services/myntra.service";
import { createSwiggyService } from "@/services/swiggy.service";

export function createApp(config: AppConfig) {
  const logger = createLogger(config.logLevel);
  const sql = createDatabase(config.databaseUrl, config.databasePoolMax);

  const startupUsers = createUserRepository(sql);
  void (async () => {
    try {
      const normalized = await startupUsers.normalizeLegacyPlans();
      const expired = await startupUsers.expireDue();
      if (normalized > 0 || expired > 0) {
        logger.info("subscriptions normalized", { normalized, expired });
      }
    } catch (error) {
      logger.error("subscription normalization failed", {
        reason: error instanceof Error ? error.message : String(error),
      });
    }
  })();

  const fallbackPool = createFallbackProxyPool();
  const gateService = createGateService(
    createGateRepository(config.gatesDir, config.disabledGates),
    createGateResponseRepository(),
    createBinLookup(fetch),
    createHitNotifier(fetch),
    fallbackPool,
  );
  const userRepository = createUserRepository(sql);
  const subscriptionRepository = createSubscriptionRepository(sql);
  const accountRepository = createAccountRepository(sql);
  const batchRepository = createBatchRepository(sql);
  const leaderboardRepository = createLeaderboardRepository(sql);
  const swiggySessionRepository = createSwiggySessionRepository(sql);
  const myntraSessionRepository = createMyntraSessionRepository(sql);
  const flipkartSessionRepository = createFlipkartSessionRepository(sql);
  const recorder = createDailyRecorder(sql, logger, (telegramIds) =>
    userRepository.idsByTelegramId(telegramIds),
  );
  const checkouterService = createCheckouterService(
    createBinLookup(fetch),
    createHitNotifier(fetch),
  );

  const gateController = createGateController(gateService, recorder);
  const checkouterController = createCheckouterController(checkouterService, recorder);
  const botController = createBotController(
    createBotService(userRepository, accountRepository, createProxyChecker()),
    createBatchService(
      userRepository,
      batchRepository,
      subscriptionRepository,
      gateService,
      logger,
      config.batchConcurrency,
    ),
    createLeaderboardService(leaderboardRepository),
    gateService,
    createMyntraService(myntraSessionRepository, checkouterService, fallbackPool),
    createSwiggyService(swiggySessionRepository),
    createFlipkartService(flipkartSessionRepository, checkouterService),
    recorder,
  );

  return new Elysia()
    .use(requestLogger(logger))
    .use(errorHandler(logger))
    .use(createHealthRoutes())
    .use(createV1Routes(gateController, checkouterController, botController, config.botApiKey))
    .onStop(async () => {
      await recorder.close();
    });
}
