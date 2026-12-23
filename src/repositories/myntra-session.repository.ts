import type { Database } from "@/core/database";

export type MyntraSession = {
  readonly telegramId: string;
  readonly cookie: string;
  readonly updatedAt: string;
};

type SessionRow = {
  telegram_id: string;
  cookie: string;
  updated_at: Date;
};

export type MyntraSessionRepository = {
  readonly get: (telegramId: string) => Promise<MyntraSession | null>;
  readonly save: (telegramId: string, cookie: string) => Promise<MyntraSession>;
  readonly remove: (telegramId: string) => Promise<boolean>;
};

function toSession(row: SessionRow): MyntraSession {
  return {
    telegramId: row.telegram_id,
    cookie: row.cookie,
    updatedAt: row.updated_at.toISOString(),
  };
}

export function createMyntraSessionRepository(sql: Database): MyntraSessionRepository {
  let schema: Promise<void> | null = null;
  const ensureSchema = (): Promise<void> => {
    if (!schema) {
      schema = sql`
        create table if not exists myntra_sessions (
          telegram_id text primary key,
          cookie text not null,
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
        select telegram_id, cookie, updated_at
        from myntra_sessions
        where telegram_id = ${telegramId}
        limit 1
      `;
      const row = rows[0];
      return row ? toSession(row) : null;
    },

    async save(telegramId, cookie) {
      await ensureSchema();
      const rows = await sql<SessionRow[]>`
        insert into myntra_sessions (telegram_id, cookie, updated_at)
        values (${telegramId}, ${cookie}, now())
        on conflict (telegram_id) do update set
          cookie = excluded.cookie,
          updated_at = now()
        returning telegram_id, cookie, updated_at
      `;
      const row = rows[0];
      if (!row) {
        throw new Error("Failed to save Myntra session");
      }
      return toSession(row);
    },

    async remove(telegramId) {
      await ensureSchema();
      const rows = await sql`
        delete from myntra_sessions
        where telegram_id = ${telegramId}
        returning telegram_id
      `;
      return rows.length > 0;
    },
  };
}