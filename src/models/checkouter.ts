export type CheckouterStatus =
  | "charged"
  | "approved"
  | "declined"
  | "error";

export type CheckouterResult = {
  readonly status: CheckouterStatus;
  readonly response: string;
};

export type CheckouterRequest = {
  readonly checkouter: string;
  readonly card: {
    readonly number: string;
    readonly month: number;
    readonly year: number;
    readonly cvv: string;
  };
  readonly url?: string;
  readonly key?: string;
  readonly secret?: string;
  readonly pno?: string;
  readonly amount?: string;
  readonly cookie?: string;
  readonly proxy?: string;
  readonly fetch: typeof fetch;
};

export type CheckouterInfo = {
  readonly id: string;
  readonly name: string;
  readonly input: "url" | "key" | "jio" | "myntra" | "flipkart" | "none";
};

export type RawOutcome = {
  readonly status: string;
  readonly message: string;
};

export type CheckouterModule = {
  readonly id: string;
  readonly name: string;
  readonly input: CheckouterInfo["input"];
  readonly run: (request: CheckouterRequest) => Promise<CheckouterResult>;
};

export const checkoutersResponses = {
  charged: (response = "Charged"): CheckouterResult => ({ status: "charged", response }),
  approved: (response = "Approved"): CheckouterResult => ({ status: "approved", response }),
  declined: (response = "Declined"): CheckouterResult => ({ status: "declined", response }),
  error: (response = "Error"): CheckouterResult => ({ status: "error", response }),
};

export function classifyRawOutcome(outcome: RawOutcome): CheckouterResult {
  const status = outcome.status.toLowerCase();
  const message = outcome.message || "Unknown";
  if (status === "succeeded" || status === "success" || status === "charged") {
    return { status: "charged", response: message };
  }
  if (
    status === "requires_action" ||
    status === "processing" ||
    status === "pending" ||
    status === "approved"
  ) {
    return { status: "approved", response: message };
  }
  if (status === "error" || status === "unknown") {
    return { status: "error", response: message };
  }
  return { status: "declined", response: message };
}