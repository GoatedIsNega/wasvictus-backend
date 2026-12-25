import { join } from "node:path";
import { z } from "zod";

const envSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().int().positive().default(3000),
  LOG_LEVEL: z.enum(["debug", "info", "warn", "error"]).default("info"),
  DISABLED_GATES: z.string().default("paypal-7-99"),
  DATABASE_URL: z.string().min(1),
  DATABASE_POOL_MAX: z.coerce.number().int().positive().default(25),
  BOT_API_KEY: z.string().min(1),
  BATCH_CONCURRENCY: z.coerce.number().int().positive().default(16),
  WEB_WORKERS: z.coerce.number().int().positive().default(1),
  FDM_KEY: z.string().optional(),
  TEMP_MAIL_DOMAIN: z.string().default("inboxlumo.com"),
});

export type AppConfig = {
  readonly env: "development" | "test" | "production";
  readonly port: number;
  readonly logLevel: "debug" | "info" | "warn" | "error";
  readonly gatesDir: string;
  readonly disabledGates: readonly string[];
  readonly databaseUrl: string;
  readonly databasePoolMax: number;
  readonly botApiKey: string;
  readonly batchConcurrency: number;
  readonly fdmKey?: string;
  readonly tempMailDomain: string;
};

export function loadConfig(source: Record<string, string | undefined> = Bun.env): AppConfig {
  const parsed = envSchema.safeParse(source);

  if (!parsed.success) {
    const details = parsed.error.issues
      .map((issue) => `${issue.path.join(".")}: ${issue.message}`)
      .join("; ");
    throw new Error(`Invalid configuration: ${details}`);
  }

  return {
    env: parsed.data.NODE_ENV,
    port: parsed.data.PORT,
    logLevel: parsed.data.LOG_LEVEL,
    gatesDir: join(import.meta.dir, "..", "gates"),
    disabledGates: parsed.data.DISABLED_GATES.split(",")
      .map((name) => name.trim())
      .filter((name) => name.length > 0),
    databaseUrl: parsed.data.DATABASE_URL,
    databasePoolMax: parsed.data.DATABASE_POOL_MAX,
    botApiKey: parsed.data.BOT_API_KEY,
    batchConcurrency: parsed.data.BATCH_CONCURRENCY,
    fdmKey: parsed.data.FDM_KEY,
    tempMailDomain: parsed.data.TEMP_MAIL_DOMAIN,
  };
}
