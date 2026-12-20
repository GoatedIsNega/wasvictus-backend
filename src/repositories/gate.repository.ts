import { join } from "node:path";
import { AppError } from "@/core/errors";
import type { GateInfo, GateModule } from "@/models/gate";

export type GateRepository = {
  readonly loadGate: (gateName: string, variant: string) => Promise<GateModule | null>;
  readonly listGates: () => Promise<readonly GateInfo[]>;
};

export function createGateRepository(
  gatesDir: string,
  disabledGates: readonly string[],
): GateRepository {
  const cache = new Map<string, GateModule>();
  let gateList: readonly GateInfo[] | null = null;

  return {
    async loadGate(gateName, variant) {
      const identifier = `${gateName}-${variant}`;
      if (disabledGates.includes(gateName) || disabledGates.includes(identifier)) {
        return null;
      }
      const cached = cache.get(identifier);
      if (cached) {
        return cached;
      }

      const pattern = `${gateName}/${identifier}.ts`;
      const matches: string[] = [];
      for await (const match of new Bun.Glob(pattern).scan({ cwd: gatesDir })) {
        matches.push(match);
      }
      if (matches.length === 0) {
        return null;
      }

      const loaded: unknown = await import(join(gatesDir, matches[0] as string));
      const gateModule = toGateModule(loaded, identifier);
      cache.set(identifier, gateModule);
      return gateModule;
    },

    async listGates() {
      if (gateList) {
        return gateList;
      }
      const enabled: GateInfo[] = [];
      for await (const match of new Bun.Glob("*/*.ts").scan({ cwd: gatesDir })) {
        const normalized = match.replace(/\\/g, "/");
        const parts = normalized.split("/");
        const file = parts.at(-1) ?? normalized;
        const folder = parts.at(-2) ?? "";
        if (file === "responses.ts") continue;
        const id = file.replace(/\.ts$/, "");
        const separatorIndex = id.indexOf("-");
        if (separatorIndex === -1) continue;
        const name = id.slice(0, separatorIndex);
        if (disabledGates.includes(name) || disabledGates.includes(id)) continue;
        const loaded: unknown = await import(join(gatesDir, normalized));
        const module = toGateModule(loaded, id);
        enabled.push({
          id,
          name: folder || name,
          variant: id.slice(separatorIndex + 1),
          command: module.command,
          category: module.category,
        });
      }
      gateList = enabled.sort((left, right) => left.id.localeCompare(right.id));
      return gateList;
    },
  };
}

function toGateModule(loaded: unknown, identifier: string): GateModule {
  if (typeof loaded !== "object" || loaded === null) {
    throw new AppError("INTERNAL", `Gate ${identifier} is invalid`);
  }
  const record = loaded as Record<string, unknown>;
  const candidate = record.default ?? record.gate ?? record;
  if (typeof candidate !== "object" || candidate === null) {
    throw new AppError("INTERNAL", `Gate ${identifier} is invalid`);
  }
  const module = candidate as Record<string, unknown>;
  const check = module.check;
  if (typeof check !== "function") {
    throw new AppError("INTERNAL", `Gate ${identifier} is invalid`);
  }
  const command = module.command;
  if (typeof command !== "string" || !command) {
    throw new AppError("INTERNAL", `Gate ${identifier} has no command`);
  }
  const category = module.category;
  if (category !== "auth" && category !== "charge" && category !== "other") {
    throw new AppError("INTERNAL", `Gate ${identifier} has no category`);
  }
  return { command, category, check: check as GateModule["check"] };
}
