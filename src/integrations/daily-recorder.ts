import type { Logger } from "@/core/logger";
import type { Database } from "@/core/database";
import type { GateStatus } from "@/models/gate";

export type DailyActivity = {
  readonly telegramId: string;
  readonly status: GateStatus;
};

export type DailyRecorder = {
  readonly record: (activity: DailyActivity) => void;
  readonly flush: () => Promise<void>;
  readonly close: () => Promise<void>;
};

type Pending = {
  checks: number;
  hits: number;
  dies: number;
  charged: number;
};

const flushIntervalMs = 2000;
const maxPending = 50_000;

function isHit(status: GateStatus): boolean {
  return status === "charged" || status === "approved";
}

function isDie(status: GateStatus): boolean {
  return status === "declined";
}

function isCharged(status: GateStatus): boolean {
  return status === "charged";
}

function emptyTally(): Pending {
  return { checks: 0, hits: 0, dies: 0, charged: 0 };
}

export function createDailyRecorder(
  sql: Database,
  logger: Logger,
  knownUsers: (telegramIds: readonly string[]) => Promise<Map<string, number>>,
): DailyRecorder {
  let pending = new Map<string, Pending>();
  let timer: ReturnType<typeof setInterval> | undefined;
  let flushing: Promise<void> | null = null;
  let closed = false;

  const schedule = (): void => {
    if (timer !== undefined || closed) return;
    timer = setInterval(() => {
      void flush();
    }, flushIntervalMs);
    timer.unref?.();
  };

  const flush = async (): Promise<void> => {
    if (flushing) {
      await flushing;
    }
    let attempt = 0;
    while (pending.size > 0 && attempt < 3) {
      attempt += 1;
      const batch = pending;
      pending = new Map();

      const task = (async () => {
        try {
          const ids = [...batch.keys()];
          const resolved = await knownUsers(ids);
          const rows: {
            userId: number;
            checks: number;
            hits: number;
            dies: number;
            charged: number;
          }[] = [];
          for (const [telegramId, tally] of batch) {
            const userId = resolved.get(telegramId);
            if (userId === undefined) continue;
            rows.push({
              userId,
              checks: tally.checks,
              hits: tally.hits,
              dies: tally.dies,
              charged: tally.charged,
            });
          }
          if (rows.length === 0) return;

          const userIds = rows.map((row) => row.userId);
          const checks = rows.map((row) => row.checks);
          const hits = rows.map((row) => row.hits);
          const dies = rows.map((row) => row.dies);
          const charged = rows.map((row) => row.charged);

          await sql.begin(async (tx) => {
          await tx`
            insert into user_stats (
              user_id, total_checks, successful_checks, total_hits, total_dies,
              live_hits, dead_hits, daily_checks, daily_hits, daily_reset_at,
              weekly_checks, weekly_hits, weekly_reset_at, last_check_at
            )
            select
              user_id, checks, hits, hits, dies, hits, dies,
              checks, hits, now()::timestamp, checks, hits, now()::timestamp, now()
            from unnest(
              ${userIds}::int[], ${checks}::int[], ${hits}::int[], ${dies}::int[]
            ) as t(user_id, checks, hits, dies)
            on conflict (user_id) do update set
              total_checks = user_stats.total_checks + excluded.total_checks,
              successful_checks = user_stats.successful_checks + excluded.successful_checks,
              total_hits = user_stats.total_hits + excluded.total_hits,
              total_dies = user_stats.total_dies + excluded.total_dies,
              live_hits = user_stats.live_hits + excluded.live_hits,
              dead_hits = user_stats.dead_hits + excluded.dead_hits,
              daily_checks = case
                when user_stats.daily_reset_at is null
                  or user_stats.daily_reset_at < date_trunc('day', now()::timestamp)
                then excluded.daily_checks
                else user_stats.daily_checks + excluded.daily_checks
              end,
              daily_hits = case
                when user_stats.daily_reset_at is null
                  or user_stats.daily_reset_at < date_trunc('day', now()::timestamp)
                then excluded.daily_hits
                else user_stats.daily_hits + excluded.daily_hits
              end,
              daily_reset_at = now()::timestamp,
              weekly_checks = case
                when user_stats.weekly_reset_at is null
                  or user_stats.weekly_reset_at < date_trunc('week', now()::timestamp)
                then excluded.weekly_checks
                else user_stats.weekly_checks + excluded.weekly_checks
              end,
              weekly_hits = case
                when user_stats.weekly_reset_at is null
                  or user_stats.weekly_reset_at < date_trunc('week', now()::timestamp)
                then excluded.weekly_hits
                else user_stats.weekly_hits + excluded.weekly_hits
              end,
              weekly_reset_at = now()::timestamp,
              last_check_at = now()
          `;

          await tx`
            insert into check_counts (user_id, total_checks, total_hits, total_dies, updated_at)
            select user_id, checks, hits, dies, now()
            from unnest(
              ${userIds}::int[], ${checks}::int[], ${hits}::int[], ${dies}::int[]
            ) as t(user_id, checks, hits, dies)
            on conflict (user_id) do update set
              total_checks = check_counts.total_checks + excluded.total_checks,
              total_hits = check_counts.total_hits + excluded.total_hits,
              total_dies = check_counts.total_dies + excluded.total_dies,
              updated_at = now()
          `;

          await tx`
            update subscriptions set
              daily_checks = subscriptions.daily_checks + t.checks,
              monthly_checks = subscriptions.monthly_checks + t.checks,
              updated_at = now()
            from unnest(
              ${userIds}::int[], ${checks}::int[]
            ) as t(user_id, checks)
            where subscriptions.user_id = t.user_id
          `;

          await tx`
            insert into rank_daily (user_id, day, charged, updated_at)
            select user_id, current_date, charged, now()
            from unnest(${userIds}::int[], ${charged}::int[]) as t(user_id, charged)
            where charged > 0
            on conflict (user_id, day) do update set
              charged = rank_daily.charged + excluded.charged,
              updated_at = now()
          `;

          await tx`
            insert into rank_lifetime (user_id, charged, updated_at)
            select user_id, charged, now()
            from unnest(${userIds}::int[], ${charged}::int[]) as t(user_id, charged)
            where charged > 0
            on conflict (user_id) do update set
              charged = rank_lifetime.charged + excluded.charged,
              updated_at = now()
          `;
        });
      } catch (error) {
        logger.error("daily recorder flush failed", {
          reason: error instanceof Error ? error.message : String(error),
          pending: batch.size,
        });
        for (const [telegramId, tally] of batch) {
          const existing = pending.get(telegramId);
          if (existing === undefined) {
            pending.set(telegramId, tally);
          } else {
            existing.checks += tally.checks;
            existing.hits += tally.hits;
            existing.dies += tally.dies;
            existing.charged += tally.charged;
          }
        }
        if (pending.size > maxPending) {
          pending = new Map();
        }
        throw error;
      }
    })();

    flushing = task;
    try {
      await task;
    } catch {
      attempt = 3;
    } finally {
      if (flushing === task) {
        flushing = null;
      }
    }
    }
  };

  return {
    record(activity) {
      const existing = pending.get(activity.telegramId) ?? emptyTally();
      existing.checks += 1;
      if (isHit(activity.status)) existing.hits += 1;
      if (isDie(activity.status)) existing.dies += 1;
      if (isCharged(activity.status)) existing.charged += 1;
      pending.set(activity.telegramId, existing);
      schedule();
    },

    async flush() {
      await flush();
    },

    async close() {
      closed = true;
      if (timer !== undefined) {
        clearInterval(timer);
        timer = undefined;
      }
      await flush();
      if (flushing) {
        await flushing;
      }
    },
  };
}