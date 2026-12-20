import { Elysia } from "elysia";
import { ok } from "@/core/http";

export function createHealthRoutes() {
  return new Elysia({ name: "health-routes" })
    .get("/health", () => ok({ status: "ok" }))
    .get("/ready", () => ok({ status: "ready" }));
}
