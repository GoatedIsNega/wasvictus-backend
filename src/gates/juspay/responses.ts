import type { GateResponses, GateResult } from "@/models/gate";

export const responses: GateResponses = {
  charged: (response = "Charged ₹0.10") => ({ response, status: "charged" }),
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
    phrases: ["incorrect cvv", "incorrect_cvv", "invalid cvv", "wrong cvv", "cvv mismatch", "invalid cvv/cvc"],
  },
  {
    code: "incorrect_card_details",
    label: "Incorrect Card Details",
    phrases: ["card details entered are incorrect", "incorrect card details", "card details are incorrect"],
  },
  {
    code: "incorrect_otp",
    label: "Incorrect OTP",
    phrases: ["incorrect otp", "invalid otp", "wrong otp", "otp is incorrect"],
  },
  {
    code: "incorrect_zip",
    label: "Incorrect Zip",
    phrases: ["incorrect zip", "zip code is incorrect", "incorrect postal code"],
  },
  {
    code: "authentication_required",
    label: "3DS Required",
    phrases: ["authentication required", "3ds required", "card not enrolled", "not enrolled"],
  },
];

const declinedCodes: readonly CodeEntry[] = [
  {
    code: "card_declined",
    label: "Card Declined",
    phrases: ["card declined", "card_declined", "declined", "declined by issuer"],
  },
  {
    code: "do_not_honor",
    label: "Do Not Honor",
    phrases: ["do not honor", "do_not_honor"],
  },
  {
    code: "card_expired",
    label: "Card Expired",
    phrases: ["card expired", "card_expired", "expired card", "card already expired"],
  },
  {
    code: "invalid_card_number",
    label: "Invalid Card Number",
    phrases: ["card number is invalid", "invalid card number", "invalid_card_number", "invalid value"],
  },
  {
    code: "invalid_cvv",
    label: "Invalid CVV",
    phrases: ["invalid cvv", "invalid_cvv", "cvv is invalid"],
  },
  {
    code: "invalid_request",
    label: "Invalid Request",
    phrases: ["invalid_request_error"],
  },
  {
    code: "transaction_limit_exceeded",
    label: "Transaction Limit Exceeded",
    phrases: ["transaction limit exceeded", "limit exceeded"],
  },
  {
    code: "risk_check_failed",
    label: "Risk Check Failed",
    phrases: ["risk check failed", "risk denied"],
  },
  {
    code: "security_check_failed",
    label: "Risk Check Failed",
    phrases: [
      "security reasons",
      "unable to proceed with this card",
      "international transaction is not enabled",
      "international transaction not enabled",
      "international transactions are not allowed",
    ],
  },
];

function normalize(value: string): string {
  return value.trim().toLowerCase().replace(/\s+/g, " ");
}

function earliestMatch(text: string): { approved: boolean; label: string } | undefined {
  const lower = normalize(text);
  const normalizedCode = lower.replace(/[\s-]+/g, "_");
  let best: { approved: boolean; label: string; index: number } | undefined;
  const consider = (index: number, approved: boolean, label: string) => {
    if (index < 0) return;
    if (!best || index < best.index) best = { approved, label, index };
  };
  for (const entry of approvedCodes) {
    consider(normalizedCode.indexOf(entry.code), true, entry.label);
    for (const phrase of entry.phrases) consider(lower.indexOf(phrase), true, entry.label);
  }
  for (const entry of declinedCodes) {
    consider(normalizedCode.indexOf(entry.code), false, entry.label);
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

type ErrorBody = {
  readonly error_code?: unknown;
  readonly error_message?: unknown;
  readonly status?: unknown;
  readonly error_info?: { readonly developer_message?: unknown; readonly user_message?: unknown };
};

export function classifyTxnsError(status: number, text: string): GateResult {
  let parsed: ErrorBody | undefined;
  try {
    parsed = JSON.parse(text) as ErrorBody;
  } catch {
    parsed = undefined;
  }
  if (parsed) {
    const code = typeof parsed.error_code === "string" ? parsed.error_code : "";
    const message =
      typeof parsed.error_message === "string" ? parsed.error_message : "";
    if (code === "card_expired") {
      return responses.declined("Card Expired");
    }
    if (code === "invalid_card_number" || code === "INVALID_INPUT") {
      return responses.declined(message ? classifyMessage(message).response : "Invalid Card Number");
    }
    if (message) {
      const classified = classifyMessage(message);
      if (classified.status !== "error") return classified;
    }
  }
  const trimmed = text.trim();
  if (trimmed) {
    const classified = classifyMessage(trimmed.slice(0, 300));
    if (classified.status !== "error") return classified;
  }
  return responses.error(status >= 400 ? `HTTP ${status}` : "Unclassified response");
}