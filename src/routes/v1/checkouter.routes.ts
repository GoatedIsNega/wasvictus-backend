import { Elysia, t } from "elysia";
import type { CheckouterController } from "@/controllers/checkouter.controller";

export function createCheckouterRoutes(controller: CheckouterController) {
  return new Elysia({ name: "checkouter-routes" })
    .get("/checkouter", () => controller.list())
    .get(
      "/checkouter/:checkouterId",
      ({ params, query }) => controller.check(params.checkouterId, query),
      {
        query: t.Object({
          cc: t.String({ minLength: 1 }),
          url: t.Optional(t.String()),
          key: t.Optional(t.String()),
          secret: t.Optional(t.String()),
          pno: t.Optional(t.String()),
          amount: t.Optional(t.String()),
          proxy: t.Optional(t.String()),
          telegramId: t.Optional(t.String()),
        }),
      },
    );
}