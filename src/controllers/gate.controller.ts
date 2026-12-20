import { AppError } from "@/core/errors";
import { ok } from "@/core/http";
import type { GateService } from "@/services/gate.service";

export type GateController = {
  readonly check: (identifier: string, cc: string, proxy?: string) => Promise<Response>;
  readonly listResponses: (gateName: string) => Response;
  readonly missingName: () => never;
};

export function createGateController(service: GateService): GateController {
  return {
    async check(identifier, cc, proxy) {
      const response = await service.check(identifier, cc, proxy);
      return ok(response);
    },
    listResponses(gateName) {
      return ok(service.listResponses(gateName));
    },
    missingName() {
      throw new AppError("BAD_REQUEST", "Add a gate name");
    },
  };
}
