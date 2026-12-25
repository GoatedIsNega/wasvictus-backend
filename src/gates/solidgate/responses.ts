import type { GateResponses, GateResult } from "@/models/gate";

export const responses: GateResponses = {
  charged: (response = "Charged $6.93") => ({ response, status: "charged" }),
  approved: (response = "Approved") => ({ response, status: "approved" }),
  declined: (response = "Declined") => ({ response, status: "declined" }),
  error: (response = "Error") => ({ response, status: "error" }),
};

type CodeEntry = {
  readonly code: string;
  readonly label: string;
  readonly phrases: readonly string[];
};

const approvedCodes: readonly CodeEntry[] = [
  {
    code: "insufficient_funds",
    label: "Insufficient Funds",
    phrases: ["insufficient funds", "insufficient_funds", "not enough funds", "insufficient balance"],
  },
  {
    code: "incorrect_cvv",
    label: "Incorrect CVV",
    phrases: ["incorrect cvv", "incorrect_cvc", "invalid cvv", "cvv mismatch", "security code is incorrect"],
  },
  {
    code: "incorrect_zip",
    label: "Incorrect Zip",
    phrases: ["incorrect zip", "invalid zip", "zip code is incorrect", "incorrect postal code"],
  },
  {
    code: "incorrect_address",
    label: "Incorrect Address",
    phrases: ["incorrect address", "address verification failed", "avs mismatch"],
  },
  {
    code: "transaction_limit_exceeded",
    label: "Transaction Limit Exceeded",
    phrases: ["transaction limit exceeded", "limit exceeded"],
  },
  {
    code: "3ds_required",
    label: "3DS Required",
    phrases: ["3ds required", "authentication required", "3d secure"],
  },
];

const declinedCodes: readonly CodeEntry[] = [
  {
    code: "card_declined",
    label: "Card Declined",
    phrases: ["card declined", "card_declined", "your card was declined", "declined by issuer"],
  },
  {
    code: "do_not_honor",
    label: "Do Not Honor",
    phrases: ["do not honor", "do not honour"],
  },
  {
    code: "expired_card",
    label: "Expired Card",
    phrases: ["expired card", "card expired", "card has expired"],
  },
  {
    code: "invalid_card_number",
    label: "Invalid Card Number",
    phrases: ["invalid card number", "incorrect card number", "card number is invalid"],
  },
  {
    code: "card_not_supported",
    label: "Card Not Supported",
    phrases: ["card not supported", "card type not supported"],
  },
  {
    code: "restricted_card",
    label: "Restricted Card",
    phrases: ["restricted card"],
  },
  {
    code: "lost_or_stolen_card",
    label: "Lost or Stolen Card",
    phrases: ["lost card", "stolen card", "lost or stolen"],
  },
  {
    code: "payment_failed",
    label: "Payment Failed",
    phrases: ["payment failed", "auth failed", "authentication failed", "payment declined"],
  },
  {
    code: "server_error",
    label: "Server Error",
    phrases: ["server error", "internal error"],
  },
];

function normalizeCode(value: string): string {
  return value.trim().toLowerCase().replace(/[\s-]+/g, "_");
}

function earliestMatch(text: string): { approved: boolean; label: string } | undefined {
  const normalized = normalizeCode(text);
  const lower = text.toLowerCase();
  let best: { index: number; approved: boolean; label: string } | undefined;
  const consider = (index: number, approved: boolean, label: string) => {
    if (index < 0) return;
    if (!best || index < best.index) best = { index, approved, label };
  };
  for (const entry of approvedCodes) {
    consider(normalized.indexOf(entry.code), true, entry.label);
    for (const phrase of entry.phrases) consider(lower.indexOf(phrase), true, entry.label);
  }
  for (const entry of declinedCodes) {
    consider(normalized.indexOf(entry.code), false, entry.label);
    for (const phrase of entry.phrases) consider(lower.indexOf(phrase), false, entry.label);
  }
  return best ? { approved: best.approved, label: best.label } : undefined;
}

export function classifyMessage(message: string): GateResult {
  const match = earliestMatch(message);
  if (match) {
    return match.approved ? responses.approved(match.label) : responses.declined(match.label);
  }
  const trimmed = message.trim();
  return responses.error(trimmed ? trimmed.slice(0, 200) : "Unclassified response");
}

type StatusPayload = {
  readonly order?: { readonly status?: unknown };
  readonly transactions?: Record<string, { readonly status?: unknown }>;
  readonly error?: { readonly messages?: readonly unknown[]; readonly code?: unknown };
  readonly three_ds?: { readonly flow?: unknown } | null;
};

export function classifyStatus(payload: StatusPayload): GateResult {
  const messages = (payload.error?.messages ?? [])
    .map((entry) => (typeof entry === "string" ? entry : String(entry ?? "")))
    .filter(Boolean);
  const orderStatus = typeof payload.order?.status === "string" ? payload.order.status : "";

  if (orderStatus === "ORDER_STATUS_SUCCESS" || orderStatus === "ORDER_STATUS_AUTHORIZED") {
    return responses.charged();
  }
  if (messages.length > 0) {
    for (const message of messages) {
      const match = earliestMatch(message);
      if (match) {
        return match.approved ? responses.approved(match.label) : responses.declined(match.label);
      }
    }
    return responses.declined(messages.join(" ").slice(0, 200));
  }
  if (orderStatus === "ORDER_STATUS_AUTH_FAILED" || orderStatus === "ORDER_STATUS_FAIL") {
    return responses.declined("Card Declined");
  }
  if (orderStatus === "ORDER_STATUS_PROCESSING" || orderStatus === "ORDER_STATUS_PENDING") {
    return responses.approved("Processing");
  }
  const threeDsFlow = payload.three_ds?.flow;
  if (typeof threeDsFlow === "string" && threeDsFlow) {
    return responses.approved("3DS Required");
  }
  return responses.error("Unclassified status");
}

export type VipStatusPayload = {
  readonly status: string;
  readonly declineMessage?: string;
  readonly declineDescription?: string;
  readonly verify3dsUrl?: string;
  readonly amountReceived?: unknown;
};

export function classifyVipStatus(payload: VipStatusPayload): GateResult {
  const status = payload.status.toUpperCase();
  if (status === "SUCCESS") {
    const amount = payload.amountReceived;
    return responses.charged(
      amount !== null && amount !== undefined ? `Charged $${String(amount)}` : "Charged $10",
    );
  }
  if (status === "DECLINED") {
    const message = payload.declineMessage || payload.declineDescription || "";
    if (message) {
      const classified = classifyMessage(message);
      if (classified.status !== "error") return classified;
    }
    return responses.declined("Card Declined");
  }
  if (status === "NEED_3DS") {
    return responses.approved("3DS Required");
  }
  if (status === "PROCESSING") {
    return responses.approved("Processing");
  }
  return responses.error("Unclassified status");
}