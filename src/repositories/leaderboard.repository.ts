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
          count(*) filter (where r.status = 'live')::int as hits,
          count(*)::int as checks
        from check_results r
        join check_batches b on b.id = r.batch_id
        join users u on u.id = b.user_id
        where r.created_at >= date_trunc('day', now())
        group by u.id, u.telegram_id, u.first_name, u.last_name, u.username
        having count(*) filter (where r.status = 'live') > 0
        order by hits desc, checks asc, u.id asc
        limit ${limit}
      `;
      const totals = await sql<{ count: number }[]>`
        select count(distinct b.user_id)::int as count
        from check_results r
        join check_batches b on b.id = r.batch_id
        where r.created_at >= date_trunc('day', now())
          and r.status = 'live'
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
