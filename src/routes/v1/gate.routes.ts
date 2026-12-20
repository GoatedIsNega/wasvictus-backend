import { Elysia, t } from "elysia";
import type { GateController } from "@/controllers/gate.controller";

export function createGateRoutes(controller: GateController) {
  return new Elysia({ name: "gate-routes" })
    .get("/gate", () => controller.missingName())
    .get(
      "/gate/:gateName/responses",
      ({ params }) => controller.listResponses(params.gateName),
    )
    .get(
      "/gate/:gateName",
      ({ params, query }) => controller.check(params.gateName, query.cc, query.proxy),
      {
        query: t.Object({
          cc: t.String({ minLength: 1 }),
          proxy: t.Optional(t.String()),
        }),
      },
    );
}
