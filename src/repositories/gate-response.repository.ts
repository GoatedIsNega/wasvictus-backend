import type { GateResponse } from "@/models/gate";

export type GateResponseRepository = {
  readonly append: (gateName: string, response: GateResponse) => void;
  readonly list: (gateName: string) => GateResponse[];
};

export function createGateResponseRepository(): GateResponseRepository {
  const byGate = new Map<string, GateResponse[]>();

  return {
    append(gateName, response) {
      const existing = byGate.get(gateName) ?? [];
      existing.push(response);
      byGate.set(gateName, existing);
    },
    list(gateName) {
      return [...(byGate.get(gateName) ?? [])];
    },
  };
}
