import type { GateResponse } from "@/models/gate";

export type GateResponseRepository = {
  readonly append: (gateName: string, response: GateResponse) => void;
  readonly list: (gateName: string) => GateResponse[];
};

export function createGateResponseRepository(): GateResponseRepository {
  const byGate = new Map<string, GateResponse[]>();
  const maxPerGate = 200;

  return {
    append(gateName, response) {
      const existing = byGate.get(gateName) ?? [];
      existing.push(response);
      if (existing.length > maxPerGate) {
        existing.splice(0, existing.length - maxPerGate);
      }
      byGate.set(gateName, existing);
    },
    list(gateName) {
      return [...(byGate.get(gateName) ?? [])];
    },
  };
}
