export type LogLevel = "debug" | "info" | "warn" | "error";

const order: Record<LogLevel, number> = {
  debug: 10,
  info: 20,
  warn: 30,
  error: 40,
};

export type Logger = {
  debug: (message: string, context?: Record<string, unknown>) => void;
  info: (message: string, context?: Record<string, unknown>) => void;
  warn: (message: string, context?: Record<string, unknown>) => void;
  error: (message: string, context?: Record<string, unknown>) => void;
};

export function createLogger(level: LogLevel): Logger {
  const threshold = order[level];

  const write = (entryLevel: LogLevel, message: string, context?: Record<string, unknown>) => {
    if (order[entryLevel] < threshold) return;
    const line = JSON.stringify({
      level: entryLevel,
      time: new Date().toISOString(),
      message,
      ...context,
    });
    if (entryLevel === "error") {
      console.error(line);
      return;
    }
    console.log(line);
  };

  return {
    debug: (message, context) => write("debug", message, context),
    info: (message, context) => write("info", message, context),
    warn: (message, context) => write("warn", message, context),
    error: (message, context) => write("error", message, context),
  };
}
