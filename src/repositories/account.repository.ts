import type { Database } from "@/core/database";
import type {
  AddProxyInput,
  CreateRedeemCodeInput,
  RedeemCode,
  RedeemOutcome,
  UserProxy,
} from "@/models/account";

type ProxyRow = {
  id: number;
  label: string | null;
  host: string;
  port: number;
  username: string | null;
  password: string | null;
  type: string;
  status: string;
  country: string | null;
  ping_ms: number | null;
  last_checked: Date | null;
  created_at: Date;
};

type RedeemRow = {
  id: number;
  plan: string;
  duration: number;
  max_uses: number;
  used_count: number;
  is_active: number;
  created_at: Date;
};

export type AccountRepository = {
  readonly listProxies: (userId: number, limit: number) => Promise<readonly UserProxy[]>;
  readonly findProxy: (userId: number, proxyId: number) => Promise<UserProxy | null>;
  readonly addProxy: (input: AddProxyInput) => Promise<UserProxy>;
  readonly deleteProxy: (userId: number, proxyId: number) => Promise<boolean>;
  readonly setProxiesStatus: (userId: number, status: string) => Promise<number>;
  readonly deleteAllProxies: (userId: number) => Promise<number>;
  readonly updateProxyResult: (
    userId: number,
    proxyId: number,
    status: string,
    pingMs: number,
    country: string,
  ) => Promise<boolean>;
  readonly redeem: (userId: number, code: string) => Promise<RedeemOutcome>;
  readonly createRedeemCode: (input: CreateRedeemCodeInput) => Promise<RedeemCode>;
  readonly listRedeemCodes: (limit: number) => Promise<readonly RedeemCode[]>;
  readonly deleteRedeemCode: (code: string) => Promise<{ readonly deleted: boolean; readonly expiredUsers: number }>;
};

function toProxy(row: ProxyRow): UserProxy {
  const auth =
    row.username !== null && row.username !== ""
      ? `${encodeURIComponent(row.username)}${row.password !== null && row.password !== "" ? `:${encodeURIComponent(row.password)}` : ""}@`
      : "";
  return {
    id: row.id,
    label: row.label,
    host: row.host,
    port: row.port,
    username: row.username,
    type: row.type,
    status: row.status,
    url: `${row.type}://${auth}${row.host}:${row.port}`,
    country: row.country,
    pingMs: row.ping_ms ?? 0,
    lastChecked: row.last_checked ? row.last_checked.toISOString() : null,
    createdAt: row.created_at.toISOString(),
  };
}

function toRedeemCode(row: RedeemRow): RedeemCode {
  return {
    id: row.id,
    code: "",
    plan: row.plan,
    days: row.duration,
    maxUses: row.max_uses,
    usedCount: row.used_count,
    isActive: row.is_active === 1,
    createdAt: row.created_at.toISOString(),
  };
}

export function createAccountRepository(sql: Database): AccountRepository {
  return {
    async listProxies(userId, limit) {
      const rows = await sql<ProxyRow[]>`
        select id, label, host, port, username, password, type, status, country, ping_ms, last_checked, created_at
        from user_proxies
        where user_id = ${userId}
        order by created_at desc, id desc
        limit ${limit}
      `;
      return rows.map(toProxy);
    },

    async findProxy(userId, proxyId) {
      const rows = await sql<ProxyRow[]>`
        select id, label, host, port, username, password, type, status, country, ping_ms, last_checked, created_at
        from user_proxies
        where id = ${proxyId} and user_id = ${userId}
        limit 1
      `;
      const row = rows[0];
      return row ? toProxy(row) : null;
    },

    async addProxy(input) {
      const rows = await sql<ProxyRow[]>`
        insert into user_proxies (user_id, label, host, port, username, password, type, status, updated_at)
        values (
          ${input.userId},
          ${input.label ?? null},
          ${input.host},
          ${input.port},
          ${input.username ?? null},
          ${input.password ?? null},
          ${input.type},
          'disabled',
          now()
        )
        on conflict (user_id, host, port, coalesce(username, '')) do update set
          label = coalesce(excluded.label, user_proxies.label),
          password = coalesce(excluded.password, user_proxies.password),
          type = excluded.type,
          status = user_proxies.status,
          updated_at = now()
        returning id, label, host, port, username, password, type, status, created_at
      `;
      const row = rows[0];
      if (!row) {
        throw new Error("PROXY_SAVE_FAILED");
      }
      return toProxy(row);
    },

    async deleteProxy(userId, proxyId) {
      const rows = await sql`
        delete from user_proxies where id = ${proxyId} and user_id = ${userId} returning id
      `;
      return rows.length > 0;
    },

    async setProxiesStatus(userId, status) {
      const rows = await sql<{ id: number }[]>`
        update user_proxies set status = ${status}, updated_at = now()
        where user_id = ${userId} returning id
      `;
      return rows.length;
    },

    async deleteAllProxies(userId) {
      const rows = await sql<{ id: number }[]>`
        delete from user_proxies where user_id = ${userId} returning id
      `;
      return rows.length;
    },

    async updateProxyResult(userId, proxyId, status, pingMs, country) {
      const rows = await sql<{ id: number }[]>`
        update user_proxies
        set status = ${status},
            ping_ms = ${pingMs},
            country = ${country},
            last_checked = now(),
            updated_at = now()
        where id = ${proxyId} and user_id = ${userId}
        returning id
      `;
      return rows.length > 0;
    },

    async redeem(userId, code) {
      return sql.begin(async (tx) => {
        const codes = await tx<RedeemRow[]>`
          select id, plan, duration, max_uses, used_count, is_active, created_at
          from redeem_codes
          where upper(code) = upper(${code})
          limit 1
          for update
        `;
        const entry = codes[0];
        if (!entry) {
          return { ok: false, reason: "CODE_NOT_FOUND" } satisfies RedeemOutcome;
        }
        if (entry.is_active !== 1) {
          return { ok: false, reason: "CODE_INACTIVE" } satisfies RedeemOutcome;
        }
        if (entry.used_count >= entry.max_uses) {
          return { ok: false, reason: "CODE_EXHAUSTED" } satisfies RedeemOutcome;
        }

        const used = await tx`
          select id from redeem_code_usage where code_id = ${entry.id} and user_id = ${userId} limit 1
        `;
        if (used.length > 0) {
          return { ok: false, reason: "CODE_ALREADY_USED" } satisfies RedeemOutcome;
        }

        await tx`insert into redeem_code_usage (code_id, user_id) values (${entry.id}, ${userId})`;
        await tx`update redeem_codes set used_count = used_count + 1 where id = ${entry.id}`;

        const updated = await tx<{ expires_at: Date }[]>`
          insert into subscriptions (user_id, plan, expires_at, updated_at)
          values (
            ${userId},
            ${entry.plan},
            now() + (${entry.duration} || ' days')::interval,
            now()
          )
          on conflict (user_id) do update set
            plan = excluded.plan,
            expires_at = case
              when subscriptions.plan in ('trial', 'pro')
                and subscriptions.expires_at is not null
                and subscriptions.expires_at > now()
                then subscriptions.expires_at + (${entry.duration} || ' days')::interval
              else now() + (${entry.duration} || ' days')::interval
            end,
            updated_at = now()
          returning expires_at
        `;

        const expiresAt = updated[0]?.expires_at;
        if (!expiresAt) {
          throw new Error("REDEEM_APPLY_FAILED");
        }
        return {
          ok: true,
          plan: entry.plan,
          days: entry.duration,
          expiresAt: expiresAt.toISOString(),
        } satisfies RedeemOutcome;
      });
    },

    async createRedeemCode(input) {
      const rows = await sql<RedeemRow[]>`
        insert into redeem_codes (code, plan, duration, max_uses, is_active)
        values (${input.code}, ${input.plan}, ${input.days}, ${input.maxUses}, 1)
        returning id, plan, duration, max_uses, used_count, is_active, created_at
      `;
      const row = rows[0];
      if (!row) {
        throw new Error("REDEEM_CREATE_FAILED");
      }
      return { ...toRedeemCode(row), code: input.code };
    },

    async listRedeemCodes(limit) {
      const rows = await sql<(RedeemRow & { code: string })[]>`
        select id, code, plan, duration, max_uses, used_count, is_active, created_at
        from redeem_codes
        order by id desc
        limit ${limit}
      `;
      return rows.map((row) => ({ ...toRedeemCode(row), code: row.code }));
    },

    async deleteRedeemCode(code) {
      return sql.begin(async (tx) => {
        const codes = await tx<{ id: number }[]>`
          select id from redeem_codes where upper(code) = upper(${code}) limit 1 for update
        `;
        const entry = codes[0];
        if (!entry) {
          return { deleted: false, expiredUsers: 0 };
        }

        const holders = await tx<{ user_id: number }[]>`
          select user_id from redeem_code_usage where code_id = ${entry.id}
        `;
        const userIds = holders.map((holder) => holder.user_id);

        if (userIds.length > 0) {
          await tx`
            update subscriptions set plan = 'free', expires_at = null, updated_at = now()
            where user_id in ${tx(userIds)}
          `;
        }

        await tx`delete from redeem_code_usage where code_id = ${entry.id}`;
        await tx`delete from redeem_codes where id = ${entry.id}`;

        return { deleted: true, expiredUsers: userIds.length };
      });
    },
  };
}
