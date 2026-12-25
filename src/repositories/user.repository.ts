import type { Database } from "@/core/database";
import type { BotProfile, BotUser, RegisterUserInput, UserStatsView } from "@/models/bot-user";
import { toSubscription } from "@/models/subscription";

type UserRow = {
  id: number;
  telegram_id: string;
  username: string | null;
  first_name: string | null;
  last_name: string | null;
  photo_url: string | null;
  is_active: number;
  plan: string | null;
  expires_at: Date | null;
  total_checks: number | null;
  total_hits: number | null;
  total_dies: number | null;
  daily_checks: number | null;
  daily_hits: number | null;
};

export type UserRepository = {
  readonly register: (input: RegisterUserInput) => Promise<BotProfile>;
  readonly findByTelegramId: (telegramId: string) => Promise<BotUser | null>;
  readonly profile: (telegramId: string) => Promise<BotProfile | null>;
  readonly touch: (id: number) => Promise<void>;
  readonly countAll: () => Promise<number>;
  readonly countActivePaid: () => Promise<number>;
  readonly setPlan: (userId: number, plan: string, expiresAt: Date | null) => Promise<void>;
  readonly expirePlan: (userId: number) => Promise<void>;
  readonly setBanned: (telegramId: string, banned: boolean) => Promise<boolean>;
  readonly allTelegramIds: () => Promise<string[]>;
  readonly idsByTelegramId: (telegramIds: readonly string[]) => Promise<Map<string, number>>;
  readonly totals: () => Promise<{ totalHits: number; totalChecks: number }>;
  readonly expireDue: () => Promise<number>;
  readonly normalizeLegacyPlans: () => Promise<number>;
};

const selectUser = `
  select
    u.id,
    u.telegram_id,
    u.username,
    u.first_name,
    u.last_name,
    u.photo_url,
    u.is_active,
    s.plan,
    s.expires_at,
    st.total_checks,
    st.total_hits,
    st.total_dies,
    st.daily_checks,
    st.daily_hits
  from users u
  left join subscriptions s on s.user_id = u.id
  left join user_stats st on st.user_id = u.id
`;

function toUser(row: UserRow): BotUser {
  const subscription = toSubscription(row.plan, row.expires_at);
  return {
    id: row.id,
    telegramId: row.telegram_id,
    username: row.username,
    firstName: row.first_name,
    lastName: row.last_name,
    photoUrl: row.photo_url,
    isActive: row.is_active === 1,
    isBanned: row.is_active !== 1,
    plan: subscription.plan,
    planExpiresAt: subscription.expiresAt,
    subscription,
  };
}

function toStats(row: UserRow): UserStatsView {
  return {
    totalChecks: row.total_checks ?? 0,
    totalHits: row.total_hits ?? 0,
    totalDies: row.total_dies ?? 0,
    todayChecks: row.daily_checks ?? 0,
    todayHits: row.daily_hits ?? 0,
  };
}

function displayNameOf(row: UserRow): string {
  const name = [row.first_name, row.last_name].filter(Boolean).join(" ").trim();
  if (name) return name;
  if (row.username) return `@${row.username}`;
  return row.telegram_id;
}

function referralCodeFor(telegramId: string): string {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789";
  const digest = new Bun.CryptoHasher("sha256").update(telegramId).digest();
  let code = "";
  for (let index = 0; index < 10; index += 1) {
    code += alphabet[(digest[index] ?? 0) % alphabet.length];
  }
  return code;
}

async function loadProfile(sql: Database, telegramId: string): Promise<BotProfile | null> {
  const rows = await sql<UserRow[]>`
    ${sql.unsafe(selectUser)}
    where u.telegram_id = ${telegramId}
    limit 1
  `;
  const row = rows[0];
  if (!row) {
    return null;
  }
  return { user: toUser(row), stats: toStats(row) };
}

export { displayNameOf };

export function createUserRepository(sql: Database): UserRepository {
  return {
    async register(input) {
      const rows = await sql.begin(async (tx) => {
        const inserted = await tx<{ id: number }[]>`
          insert into users (telegram_id, username, first_name, last_name, photo_url, referral_code, updated_at)
          values (
            ${input.telegramId},
            ${input.username ?? null},
            ${input.firstName ?? null},
            ${input.lastName ?? null},
            ${input.photoUrl ?? null},
            ${referralCodeFor(input.telegramId)},
            now()
          )
          on conflict (telegram_id) do update set
            username = coalesce(excluded.username, users.username),
            first_name = coalesce(excluded.first_name, users.first_name),
            last_name = coalesce(excluded.last_name, users.last_name),
            photo_url = coalesce(excluded.photo_url, users.photo_url),
            updated_at = now()
          returning id
        `;

        const userId = inserted[0]?.id;
        if (userId === undefined) {
          throw new Error("USER_UPSERT_FAILED");
        }

        await tx`
          insert into subscriptions (user_id, plan, updated_at)
          values (${userId}, 'free', now())
          on conflict (user_id) do nothing
        `;
        await tx`
          insert into user_stats (user_id)
          values (${userId})
          on conflict (user_id) do nothing
        `;

        return tx<UserRow[]>`
          ${sql.unsafe(selectUser)}
          where u.id = ${userId}
          limit 1
        `;
      });

      const row = rows[0];
      if (!row) {
        throw new Error("USER_LOAD_FAILED");
      }
      return { user: toUser(row), stats: toStats(row) };
    },

    async findByTelegramId(telegramId) {
      const rows = await sql<UserRow[]>`
        ${sql.unsafe(selectUser)}
        where u.telegram_id = ${telegramId}
        limit 1
      `;
      const row = rows[0];
      return row ? toUser(row) : null;
    },

    async profile(telegramId) {
      return loadProfile(sql, telegramId);
    },

    async touch(id) {
      await sql`update users set updated_at = now() where id = ${id}`;
    },

    async countAll() {
      const rows = await sql<{ count: number }[]>`select count(*)::int as count from users`;
      return rows[0]?.count ?? 0;
    },

    async countActivePaid() {
      const rows = await sql<{ count: number }[]>`
        select count(*)::int as count
        from subscriptions
        where plan <> 'free' and expires_at is not null and expires_at > now()
      `;
      return rows[0]?.count ?? 0;
    },

    async setPlan(userId, plan, expiresAt) {
      await sql`
        insert into subscriptions (user_id, plan, expires_at, updated_at)
        values (${userId}, ${plan}, ${expiresAt}, now())
        on conflict (user_id) do update set
          plan = excluded.plan,
          expires_at = excluded.expires_at,
          updated_at = now()
      `;
    },

    async expirePlan(userId) {
      await sql`
        update subscriptions set plan = 'free', expires_at = null, updated_at = now()
        where user_id = ${userId}
      `;
    },

    async setBanned(telegramId, banned) {
      const rows = await sql<{ id: number }[]>`
        update users set is_active = ${banned ? 0 : 1}, updated_at = now()
        where telegram_id = ${telegramId}
        returning id
      `;
      return rows.length > 0;
    },

    async allTelegramIds() {
      const rows = await sql<{ telegram_id: string }[]>`
        select telegram_id from users where is_active = 1
      `;
      return rows.map((row) => row.telegram_id);
    },

    async idsByTelegramId(telegramIds) {
      const map = new Map<string, number>();
      if (telegramIds.length === 0) {
        return map;
      }
      const rows = await sql<{ id: number; telegram_id: string }[]>`
        select id, telegram_id from users
        where telegram_id = any(${[...telegramIds]}::text[])
      `;
      for (const row of rows) {
        map.set(row.telegram_id, row.id);
      }
      return map;
    },

    async totals() {
      const rows = await sql<{ total_hits: number | null; total_checks: number | null }[]>`
        select sum(total_hits)::int as total_hits, sum(total_checks)::int as total_checks from user_stats
      `;
      return {
        totalHits: rows[0]?.total_hits ?? 0,
        totalChecks: rows[0]?.total_checks ?? 0,
      };
    },

    async expireDue() {
      const rows = await sql<{ user_id: number }[]>`
        update subscriptions set plan = 'free', expires_at = null, updated_at = now()
        where plan <> 'free' and expires_at is not null and expires_at <= now()
        returning user_id
      `;
      return rows.length;
    },

    async normalizeLegacyPlans() {
      const rows = await sql<{ user_id: number }[]>`
        update subscriptions set
          plan = case
            when plan in ('starter', 'basic') then 'trial'
            when plan in ('elite', 'premium') then 'pro'
            else plan
          end,
          updated_at = now()
        where plan in ('starter', 'basic', 'elite', 'premium')
        returning user_id
      `;
      return rows.length;
    },
  };
}
