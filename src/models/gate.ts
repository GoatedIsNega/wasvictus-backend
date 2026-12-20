import type { ParsedCard } from "@/models/card";
import { parseProxy } from "@/models/proxy";
import type { ParsedProxy } from "@/models/proxy";

export type GateStatus = "charged" | "approved" | "declined" | "error";

export type GateResult = {
  readonly response: string;
  readonly status: GateStatus;
  readonly notify?: boolean;
};

export type GateContext = {
  readonly cc: string;
  readonly card: ParsedCard;
  readonly proxy?: string;
  readonly parsedProxy?: ParsedProxy;
  readonly fetch: typeof fetch;
};

export type GateCategory = "auth" | "charge" | "other";

export type GateModule = {
  readonly command: string;
  readonly category: GateCategory;
  readonly check: (context: GateContext) => Promise<GateResult>;
};

export type GateInfo = {
  readonly id: string;
  readonly name: string;
  readonly variant: string;
  readonly command: string;
  readonly category: GateCategory;
};

export type CardBin = {
  readonly brand: string;
  readonly type: string;
  readonly level: string;
  readonly bank: string;
  readonly country: string;
  readonly flag: string;
};

export type GateResponse = {
  readonly cc: string;
  readonly response: string;
  readonly status: GateStatus;
  readonly ip: string;
  readonly timetaken: string;
  readonly bin?: CardBin;
};

export type GateResponses = {
  readonly charged: (response?: string) => GateResult;
  readonly approved: (response?: string) => GateResult;
  readonly declined: (response?: string) => GateResult;
  readonly error: (response?: string) => GateResult;
};

export function parseGateIdentifier(identifier: string): { gateName: string; variant: string } {
  const separatorIndex = identifier.indexOf("-");
  if (separatorIndex === -1) {
    return { gateName: identifier, variant: "default" };
  }
  return {
    gateName: identifier.slice(0, separatorIndex),
    variant: identifier.slice(separatorIndex + 1),
  };
}

export function formatTimetaken(milliseconds: number): string {
  if (milliseconds < 1000) {
    return `${Math.round(milliseconds)}ms`;
  }
  return `${(milliseconds / 1000).toFixed(2)}s`;
}

export function proxyHost(proxy: string | undefined): string | undefined {
  if (!proxy) {
    return undefined;
  }
  const parsed = parseProxy(proxy);
  if (parsed?.ok) {
    return parsed.proxy.hostPort;
  }
  try {
    return new URL(proxy.includes("://") ? proxy : `http://${proxy}`).host;
  } catch {
    return proxy.split("@").at(-1);
  }
}
