import { ok } from "@/core/http";
import type { CheckouterService } from "@/services/checkouter.service";

export type CheckouterController = {
  readonly list: () => Response;
  readonly check: (
    id: string,
    query: {
      readonly cc: string;
      readonly url?: string;
      readonly key?: string;
      readonly secret?: string;
      readonly pno?: string;
      readonly amount?: string;
      readonly proxy?: string;
    },
  ) => Promise<Response>;
};

export function createCheckouterController(service: CheckouterService): CheckouterController {
  return {
    list() {
      return ok(service.list());
    },

    async check(id, query) {
      return ok(
        await service.check(id, query.cc, {
          url: query.url,
          key: query.key,
          secret: query.secret,
          pno: query.pno,
          amount: query.amount,
          proxy: query.proxy,
          fetch,
        }),
      );
    },
  };
}