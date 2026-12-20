import pLimit from "p-limit";
import { AppError } from "@/core/errors";
import type { Logger } from "@/core/logger";
import type { Batch, BatchDetail, CheckStatus } from "@/models/batch";
import type { GateStatus } from "@/models/gate";
import type { BatchRepository } from "@/repositories/batch.repository";
import type { SubscriptionRepository } from "@/repositories/subscription.repository";
import type { UserRepository } from "@/repositories/user.repository";
import type { GateService } from "@/services/gate.service";

export type CreateBatchRequest = {
  readonly gateId: string;
  readonly site?: string;
  readonly proxy?: string;
  readonly cards: readonly string[];
};

export type BatchHit = {
  readonly card: string;
  readonly status: GateStatus;
  readonly response: string;
};

export type BatchProgress = {
  readonly checked: number;
  readonly total: number;
  readonly charged: number;
  readonly approved: number;
  readonly declined: number;
  readonly errors: number;
  readonly finished: boolean;
  readonly hit?: BatchHit;
};

export type BatchService = {
  readonly create: (telegramId: string, request: CreateBatchRequest) => Promise<Batch>;
  readonly detail: (telegramId: string, batchId: number) => Promise<BatchDetail>;
  readonly recent: (telegramId: string, limit: number) => Promise<readonly Batch[]>;
  readonly stream: (
    telegramId: string,
    request: CreateBatchRequest,
    onProgress: (progress: BatchProgress) => void,
  ) => Promise<void>;
};

const maxCardsPerBatch = 10000;
const freeCardsPerBatch = 100;

function toCheckStatus(status: GateStatus): CheckStatus {
  if (status === "charged" || status === "approved") {
    return "live";
  }
  if (status === "declined") {
    return "dead";
  }
  return "unknown";
}

export function createBatchService(
  users: UserRepository,
  batches: BatchRepository,
  subscriptions: SubscriptionRepository,
  gates: GateService,
  logger: Logger,
  concurrency: number,
): BatchService {
  const limit = pLimit(concurrency);

  const run = async (
    batchId: number,
    userId: number,
    gateId: string,
    proxy: string | undefined,
    cards: readonly string[],
  ): Promise<void> => {
    let processed = 0;
    let liveHits = 0;
    let deadHits = 0;

    await batches.updateCounters(batchId, { processed, liveHits, deadHits, status: "running" });

    await Promise.all(
      cards.map((card) =>
        limit(async () => {
          let status: CheckStatus = "unknown";
          let message: string | undefined;
          let price: string | undefined;
          let gateway: string | undefined;

          try {
            const result = await gates.check(gateId, card, proxy);
            status = toCheckStatus(result.status);
            message = result.response;
            gateway = result.status;
          } catch (error) {
            message = error instanceof Error ? error.message : "CHECK_FAILED";
          }

          await batches.appendResult({ batchId, card, status, message, price, gateway });

          processed += 1;
          if (status === "live") {
            liveHits += 1;
          }
          if (status === "dead") {
            deadHits += 1;
          }
          await batches.updateCounters(batchId, { processed, liveHits, deadHits, status: "running" });
        }),
      ),
    );

    await batches.updateCounters(batchId, {
      processed,
      liveHits,
      deadHits,
      status: "completed",
    });
    await subscriptions.recordChecks(userId, processed, liveHits, deadHits);
  };

  return {
    async create(telegramId, request) {
      const user = await users.findByTelegramId(telegramId);
      if (!user) {
        throw new AppError("NOT_FOUND", "User is not registered");
      }
      if (!user.isActive) {
        throw new AppError("FORBIDDEN", "User is disabled");
      }

      const cards = request.cards.map((card) => card.trim()).filter((card) => card.length > 0);
      if (cards.length === 0) {
        throw new AppError("BAD_REQUEST", "Add at least one card");
      }
      if (cards.length > maxCardsPerBatch) {
        throw new AppError("BAD_REQUEST", `A batch holds at most ${maxCardsPerBatch} cards`);
      }
      const limited = user.subscription.unlimited ? cards : cards.slice(0, freeCardsPerBatch);

      const batch = await batches.create({
        userId: user.id,
        gateId: request.gateId,
        site: request.site,
        proxy: request.proxy,
        totalCards: limited.length,
      });

      void run(batch.id, user.id, request.gateId, request.proxy, limited).catch((error: unknown) => {
        logger.error("batch run failed", {
          batchId: batch.id,
          reason: error instanceof Error ? error.message : String(error),
        });
        void batches.updateCounters(batch.id, {
          processed: batch.processed,
          liveHits: batch.liveHits,
          deadHits: batch.deadHits,
          status: "failed",
        });
      });

      return batch;
    },

    async detail(telegramId, batchId) {
      const user = await users.findByTelegramId(telegramId);
      if (!user) {
        throw new AppError("NOT_FOUND", "User is not registered");
      }
      const detail = await batches.findById(user.id, batchId);
      if (!detail) {
        throw new AppError("NOT_FOUND", `Batch ${batchId} not found`);
      }
      return detail;
    },

    async recent(telegramId, limitCount) {
      const user = await users.findByTelegramId(telegramId);
      if (!user) {
        throw new AppError("NOT_FOUND", "User is not registered");
      }
      return batches.listRecent(user.id, limitCount);
    },

    async stream(telegramId, request, onProgress) {
      const user = await users.findByTelegramId(telegramId);
      if (!user) {
        throw new AppError("NOT_FOUND", "User is not registered");
      }
      if (!user.isActive) {
        throw new AppError("FORBIDDEN", "User is disabled");
      }

      const cards = request.cards.map((card) => card.trim()).filter((card) => card.length > 0);
      if (cards.length === 0) {
        throw new AppError("BAD_REQUEST", "Add at least one card");
      }
      if (cards.length > maxCardsPerBatch) {
        throw new AppError("BAD_REQUEST", `A batch holds at most ${maxCardsPerBatch} cards`);
      }
      const limited = user.subscription.unlimited ? cards : cards.slice(0, freeCardsPerBatch);

      const total = limited.length;
      let checked = 0;
      let charged = 0;
      let approved = 0;
      let declined = 0;
      let errors = 0;

      onProgress({ checked, total, charged, approved, declined, errors, finished: false });

      await Promise.all(
        limited.map((card) =>
          limit(async () => {
            let status: GateStatus = "error";
            let response = "CHECK_FAILED";
            try {
              const result = await gates.check(request.gateId, card, request.proxy);
              status = result.status;
              response = result.response;
            } catch (error) {
              response = error instanceof Error ? error.message : "CHECK_FAILED";
            }

            if (status === "charged") {
              charged += 1;
            } else if (status === "approved") {
              approved += 1;
            } else if (status === "declined") {
              declined += 1;
            } else {
              errors += 1;
            }
            checked += 1;
            onProgress({
              checked,
              total,
              charged,
              approved,
              declined,
              errors,
              finished: false,
              hit: { card, status, response },
            });
          }),
        ),
      );

      onProgress({ checked, total, charged, approved, declined, errors, finished: true });
      await subscriptions.recordChecks(user.id, checked, charged + approved, declined);
    },
  };
}
