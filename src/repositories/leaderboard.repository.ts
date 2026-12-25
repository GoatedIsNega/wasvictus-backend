import type { Database } from "@/core/database";
import type { Leaderboard, LeaderEntry } from "@/models/leaderboard";

type LeaderRow = {
  telegram_id: string;
  first_name: string | null;
  last_name: string | null;
  username: string | null;
  hits: number;
  checks: number;
};

export type LeaderboardRepository = {
  readonly allTime: (limit: number) => Promise<Leaderboard>;
  readonly daily: (limit: number) => Promise<Leaderboard>;
  readonly rankOf: (telegramId: string) => Promise<number>;
};

function nameOf(row: LeaderRow): string {
  const name = [row.first_name, row.last_name].filter(Boolean).join(" ").trim();
  if (name) return name;
  if (row.username) return `@${row.username}`;
  return row.telegram_id;
}

function toEntries(rows: readonly LeaderRow[]): LeaderEntry[] {
  return rows.map((row, index) => ({
    rank: index + 1,
    telegramId: row.telegram_id,
    name: nameOf(row),
    username: row.username,
    hits: row.hits,
    checks: row.checks,
  }));
}

export function createLeaderboardRepository(sql: Database): LeaderboardRepository {
  return {
    async allTime(limit) {
      const rows = await sql<LeaderRow[]>`
        select
          u.telegram_id,
          u.first_name,
          u.last_name,
          u.username,
          coalesce(st.total_hits, 0)::int as hits,
          coalesce(st.total_checks, 0)::int as checks
        from users u
        join user_stats st on st.user_id = u.id
        where coalesce(st.total_hits, 0) > 0
        order by hits desc, checks asc, u.id asc
        limit ${limit}
      `;
      const totals = await sql<{ count: number }[]>`
        select count(*)::int as count from user_stats where coalesce(total_hits, 0) > 0
      `;
      return {
        scope: "all",
        generatedAt: new Date().toISOString(),
        entries: toEntries(rows),
        totalParticipants: totals[0]?.count ?? 0,
      };
    },

    async daily(limit) {
      const rows = await sql<LeaderRow[]>`
        select
          u.telegram_id,
          u.first_name,
          u.last_name,
          u.username,
          rd.charged::int as hits,
          coalesce(st.daily_checks, 0)::int as checks
        from rank_daily rd
        join users u on u.id = rd.user_id
        left join user_stats st on st.user_id = rd.user_id
        where rd.day = current_date and rd.charged > 0
        order by rd.charged desc, u.id asc
        limit ${limit}
      `;
      const totals = await sql<{ count: number }[]>`
        select count(*)::int as count
        from rank_daily
        where day = current_date and charged > 0
      `;
      return {
        scope: "daily",
        generatedAt: new Date().toISOString(),
        entries: toEntries(rows),
        totalParticipants: totals[0]?.count ?? 0,
      };
    },

    async rankOf(telegramId) {
      const rows = await sql<{ rank: number }[]>`
        with scored as (
          select
            u.telegram_id,
            coalesce(st.total_hits, 0)::int as hits,
            coalesce(st.total_checks, 0)::int as checks
          from users u
          join user_stats st on st.user_id = u.id
          where coalesce(st.total_hits, 0) > 0
        )
        select count(*)::int + 1 as rank
        from scored
        where hits > (
          select hits from scored where telegram_id = ${telegramId}
        )
      `;
      return rows[0]?.rank ?? 0;
    },
  };
}
