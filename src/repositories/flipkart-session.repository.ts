import type { Database } from "@/core/database";

export type FlipkartSession = {
  readonly telegramId: string;
  readonly cookie: string;
  readonly mobile: string;
  readonly updatedAt: string;
};

type SessionRow = {
  telegram_id: string;
  cookie: string;
  mobile: string;
  updated_at: Date;
};

export type FlipkartSessionRepository = {
  readonly get: (telegramId: string) => Promise<FlipkartSession | null>;
  readonly save: (input: {
    readonly telegramId: string;
    readonly cookie: string;
    readonly mobile: string;
  }) => Promise<FlipkartSession>;
  readonly remove: (telegramId: string) => Promise<boolean>;
};

function toSession(row: SessionRow): FlipkartSession {
  return {
    telegramId: row.telegram_id,
    cookie: row.cookie,
    mobile: row.mobile,
    updatedAt: row.updated_at.toISOString(),
  };
}

export function createFlipkartSessionRepository(sql: Database): FlipkartSessionRepository {
  let schema: Promise<void> | null = null;
  const ensureSchema = (): Promise<void> => {
    if (!schema) {
      schema = sql`
        create table if not exists flipkart_sessions (
          telegram_id text primary key,
          cookie text not null,
          mobile text not null default '',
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
        select telegram_id, cookie, mobile, updated_at
        from flipkart_sessions
        where telegram_id = ${telegramId}
        limit 1
      `;
      const row = rows[0];
      return row ? toSession(row) : null;
    },

    async save(input) {
      await ensureSchema();
      const rows = await sql<SessionRow[]>`
        insert into flipkart_sessions (telegram_id, cookie, mobile, updated_at)
        values (${input.telegramId}, ${input.cookie}, ${input.mobile}, now())
        on conflict (telegram_id) do update set
          cookie = excluded.cookie,
          mobile = excluded.mobile,
          updated_at = now()
        returning telegram_id, cookie, mobile, updated_at
      `;
      const row = rows[0];
      if (!row) {
        throw new Error("Failed to save Flipkart session");
      }
      return toSession(row);
    },

    async remove(telegramId) {
      await ensureSchema();
      const rows = await sql`
        delete from flipkart_sessions
        where telegram_id = ${telegramId}
        returning telegram_id
      `;
      return rows.length > 0;
    },
  };
}