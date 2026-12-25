import { Elysia } from "elysia";
import type { Logger } from "@/core/logger";

export function requestLogger(logger: Logger) {
  const startedAt = new WeakMap<Request, number>();

  return new Elysia({ name: "request-logger" })
    .onRequest(({ request }) => {
      startedAt.set(request, performance.now());
    })
    .onAfterResponse({ as: "global" }, ({ request, set }) => {
      const start = startedAt.get(request);
      const durationMs = start === undefined ? 0 : Math.round(performance.now() - start);
      const status = typeof set.status === "number" ? set.status : 200;

      const context = {
        method: request.method,
        path: new URL(request.url).pathname,
        status,
        durationMs,
      };
      if (status >= 500 || durationMs >= 5000) {
        logger.warn("request", context);
        return;
      }
      logger.debug("request", context);
    });
}
