import { Elysia } from "elysia";
import { AppError } from "@/core/errors";

export function botAuth(apiKey: string) {
  return new Elysia({ name: "bot-auth" }).onBeforeHandle({ as: "scoped" }, ({ request }) => {
    const provided = request.headers.get("x-bot-key");
    if (!provided || provided !== apiKey) {
      throw new AppError("UNAUTHORIZED", "Invalid bot key");
    }
  });
}
