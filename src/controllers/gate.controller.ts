import { AppError } from "@/core/errors";
import { ok } from "@/core/http";
import type { DailyRecorder } from "@/integrations/daily-recorder";
import type { GateService } from "@/services/gate.service";

export type GateController = {
  readonly check: (
    identifier: string,
    cc: string,
    proxy?: string,
    telegramId?: string,
  ) => Promise<Response>;
  readonly listResponses: (gateName: string) => Response;
  readonly missingName: () => never;
};

export function createGateController(service: GateService, recorder: DailyRecorder): GateController {
  return {
    async check(identifier, cc, proxy, telegramId) {
      const response = await service.check(identifier, cc, proxy);
      if (telegramId) {
        recorder.record({ telegramId, status: response.status });
      }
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
