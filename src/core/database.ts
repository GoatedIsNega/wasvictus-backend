import postgres from "postgres";

export type Database = postgres.Sql;

export function createDatabase(url: string, maxConnections: number): Database {
  const requiresSsl = /[?&](sslmode=require|ssl=true)/i.test(url);
  return postgres(url, {
    max: maxConnections,
    idle_timeout: 20,
    connect_timeout: 10,
    prepare: true,
    ssl: requiresSsl ? "require" : false,
    onnotice: () => undefined,
  });
}
