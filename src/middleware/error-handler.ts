import { Elysia } from "elysia";
import { isAppError } from "@/core/errors";
import type { Logger } from "@/core/logger";

export function errorHandler(logger: Logger) {
  return new Elysia({ name: "error-handler" }).onError(
    { as: "global" },
    ({ code, error, set }) => {
      if (isAppError(error)) {
        if (error.status >= 500) {
          logger.error(error.message, { code: error.code });
        }
        set.status = error.status;
        return { error: { code: error.code, message: error.message } };
      }

      if (code === "NOT_FOUND") {
        set.status = 404;
        return { error: { code: "NOT_FOUND", message: "Route not found" } };
      }

      if (code === "VALIDATION" || code === "PARSE") {
        set.status = 400;
        return { error: { code: "BAD_REQUEST", message: "Invalid request" } };
      }

      logger.error("Unhandled error", {
        reason: error instanceof Error ? error.message : String(error),
      });
      set.status = 500;
      return { error: { code: "INTERNAL", message: "Internal server error" } };
    },
  );
}
