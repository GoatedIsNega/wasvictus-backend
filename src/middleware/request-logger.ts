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

      logger.info("request", {
        method: request.method,
        path: new URL(request.url).pathname,
        status: typeof set.status === "number" ? set.status : 200,
        durationMs,
      });
    });
}
