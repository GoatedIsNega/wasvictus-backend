import type { Database } from "@/core/database";
import type { UserStats } from "@/models/subscription";

type StatsRow = {
  total_checks: number;
  successful_checks: number;
  total_hits: number;
  total_dies: number;
  live_hits: number;
  dead_hits: number;
  daily_checks: number;
  daily_hits: number;
  weekly_checks: number;
  weekly_hits: number;
  last_check_at: Date | null;
};

export type SubscriptionRepository = {
  readonly stats: (userId: number) => Promise<UserStats | null>;
  readonly recordChecks: (userId: number, checks: number, hits: number, dies: number) => Promise<void>;
  readonly expireDue: () => Promise<number>;
};

export function createSubscriptionRepository(sql: Database): SubscriptionRepository {
  return {
    async stats(userId) {
      const rows = await sql<StatsRow[]>`
        select
          total_checks, successful_checks, total_hits, total_dies,
          live_hits, dead_hits, daily_checks, daily_hits,
          weekly_checks, weekly_hits, last_check_at
        from user_stats
        where user_id = ${userId}
        limit 1
      `;
      const row = rows[0];
      if (!row) {
        return null;
      }
      return {
        totalChecks: row.total_checks,
        successfulChecks: row.successful_checks,
        totalHits: row.total_hits,
        totalDies: row.total_dies,
        liveHits: row.live_hits,
        deadHits: row.dead_hits,
        dailyChecks: row.daily_checks,
        dailyHits: row.daily_hits,
        weeklyChecks: row.weekly_checks,
        weeklyHits: row.weekly_hits,
        lastCheckAt: row.last_check_at ? row.last_check_at.toISOString() : null,
      };
    },

    async recordChecks(userId, checks, hits, dies) {
      await sql.begin(async (tx) => {
        await tx`
          update user_stats set
            total_checks = total_checks + ${checks},
            successful_checks = successful_checks + ${hits},
            total_hits = total_hits + ${hits},
            total_dies = total_dies + ${dies},
            live_hits = live_hits + ${hits},
            dead_hits = dead_hits + ${dies},
            daily_checks = case
              when daily_reset_at is null or daily_reset_at < date_trunc('day', now()::timestamp)
              then ${checks}
              else daily_checks + ${checks}
            end,
            daily_hits = case
              when daily_reset_at is null or daily_reset_at < date_trunc('day', now()::timestamp)
              then ${hits}
              else daily_hits + ${hits}
            end,
            daily_reset_at = now()::timestamp,
            weekly_checks = case
              when weekly_reset_at is null or weekly_reset_at < date_trunc('week', now()::timestamp)
              then ${checks}
              else weekly_checks + ${checks}
            end,
            weekly_hits = case
              when weekly_reset_at is null or weekly_reset_at < date_trunc('week', now()::timestamp)
              then ${hits}
              else weekly_hits + ${hits}
            end,
            weekly_reset_at = now()::timestamp,
            last_check_at = now()
          where user_id = ${userId}
        `;
        await tx`
          update check_counts set
            total_checks = total_checks + ${checks},
            total_hits = total_hits + ${hits},
            total_dies = total_dies + ${dies},
            updated_at = now()
          where user_id = ${userId}
        `;
        await tx`
          update subscriptions set
            daily_checks = daily_checks + ${checks},
            monthly_checks = monthly_checks + ${checks},
            updated_at = now()
          where user_id = ${userId}
        `;
      });
    },

    async expireDue() {
      const rows = await sql<{ user_id: number }[]>`
        update subscriptions set plan = 'free', expires_at = null, updated_at = now()
        where plan <> 'free' and expires_at is not null and expires_at <= now()
        returning user_id
      `;
      return rows.length;
    },
  };
}
