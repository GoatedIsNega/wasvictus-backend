import type { Database } from "@/core/database";

export type SwiggySession = {
  readonly telegramId: string;
  readonly cookie: string;
  readonly mobile: string;
  readonly csrf: string;
  readonly deviceId: string;
  readonly updatedAt: string;
};

type SessionRow = {
  telegram_id: string;
  cookie: string;
  mobile: string;
  csrf: string;
  device_id: string;
  updated_at: Date;
};

export type SwiggySessionRepository = {
  readonly get: (telegramId: string) => Promise<SwiggySession | null>;
  readonly save: (input: SwiggySessionInput) => Promise<SwiggySession>;
  readonly remove: (telegramId: string) => Promise<boolean>;
};

export type SwiggySessionInput = {
  readonly telegramId: string;
  readonly cookie: string;
  readonly mobile: string;
  readonly csrf: string;
  readonly deviceId: string;
};

function toSession(row: SessionRow): SwiggySession {
  return {
    telegramId: row.telegram_id,
    cookie: row.cookie,
    mobile: row.mobile,
    csrf: row.csrf,
    deviceId: row.device_id,
    updatedAt: row.updated_at.toISOString(),
  };
}

export function createSwiggySessionRepository(sql: Database): SwiggySessionRepository {
  let schema: Promise<void> | null = null;
  const ensureSchema = (): Promise<void> => {
    if (!schema) {
      schema = sql`
        create table if not exists swiggy_sessions (
          telegram_id text primary key,
          cookie text not null,
          mobile text not null,
          csrf text not null,
          device_id text not null default '',
          updated_at timestamptz not null default now()
        )
      `
        .then(() => undefined)
        .catch((error) => {
          schema = null;
          throw error;
        });
    }
    return schema;
  };

  return {
    async get(telegramId) {
      await ensureSchema();
      const rows = await sql<SessionRow[]>`
        select telegram_id, cookie, mobile, csrf, device_id, updated_at
        from swiggy_sessions
        where telegram_id = ${telegramId}
        limit 1
      `;
      const row = rows[0];
      return row ? toSession(row) : null;
    },

    async save(input) {
      await ensureSchema();
      const rows = await sql<SessionRow[]>`
        insert into swiggy_sessions (telegram_id, cookie, mobile, csrf, device_id, updated_at)
        values (${input.telegramId}, ${input.cookie}, ${input.mobile}, ${input.csrf}, ${input.deviceId}, now())
        on conflict (telegram_id) do update set
          cookie = excluded.cookie,
          mobile = excluded.mobile,
          csrf = excluded.csrf,
          device_id = excluded.device_id,
          updated_at = now()
        returning telegram_id, cookie, mobile, csrf, device_id, updated_at
      `;
      const row = rows[0];
      if (!row) {
        throw new Error("Failed to save Swiggy session");
      }
      return toSession(row);
    },

    async remove(telegramId) {
      await ensureSchema();
      const rows = await sql`
        delete from swiggy_sessions
        where telegram_id = ${telegramId}
        returning telegram_id
      `;
      return rows.length > 0;
    },
  };
}