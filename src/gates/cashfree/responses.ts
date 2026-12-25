import type { GateResponses, GateResult } from "@/models/gate";

export const responses: GateResponses = {
  charged: (response = "Charged ₹9") => ({ response, status: "charged" }),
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
    phrases: [
      "insufficient funds",
      "insufficient_funds",
      "not enough funds",
      "insufficient balance",
      "insufficient_fund",
    ],
  },
  {
    code: "incorrect_cvv",
    label: "Incorrect CVV",
    phrases: [
      "incorrect cvv",
      "incorrect_cvv",
      "invalid cvv",
      "invalid_cvv",
      "cvv mismatch",
      "cvv2_not_allowed",
      "cvv2 not allowed",
      "security code is incorrect",
      "security code is invalid",
    ],
  },
  {
    code: "incorrect_zip",
    label: "Incorrect Zip",
    phrases: ["incorrect zip", "incorrect_zip", "postal code is incorrect", "zip code is incorrect"],
  },
  {
    code: "incorrect_address",
    label: "Incorrect Address",
    phrases: ["incorrect address", "incorrect_address", "address verification failed", "avs mismatch"],
  },
  {
    code: "transaction_limit_exceeded",
    label: "Transaction Limit Exceeded",
    phrases: ["transaction_limit_exceeded", "transaction limit exceeded", "limit exceeded"],
  },
  {
    code: "payment_cancelled",
    label: "Payment Cancelled",
    phrases: ["payment_cancelled", "payment cancelled"],
  },
];

const declinedCodes: readonly CodeEntry[] = [
  {
    code: "potential_risk_found",
    label: "Risk Check Failed",
    phrases: ["potential_risk_found", "rejected due to potential risk", "potential risk"],
  },
  {
    code: "bank_processing_failure",
    label: "Bank Processing Failure",
    phrases: ["bank_processing_failure", "transaction cannot be initiated"],
  },
  {
    code: "card_declined",
    label: "Card Declined",
    phrases: ["card_declined", "card declined", "card has been declined", "your card was declined"],
  },
  {
    code: "payment_declined",
    label: "Payment Declined",
    phrases: ["payment_declined", "payment declined"],
  },
  {
    code: "do_not_honor",
    label: "Do Not Honor",
    phrases: ["do_not_honor", "do not honor", "do not honour"],
  },
  {
    code: "expired_card",
    label: "Expired Card",
    phrases: ["expired_card", "card_expired", "card has expired", "expired card"],
  },
  {
    code: "invalid_card_number",
    label: "Invalid Card Number",
    phrases: ["invalid_card_number", "invalid card number", "card number is invalid"],
  },
  {
    code: "card_type_not_supported",
    label: "Card Type Not Supported",
    phrases: ["card_type_not_supported", "card type not supported", "card not supported"],
  },
  {
    code: "incorrect_card_details",
    label: "Incorrect Card Details",
    phrases: ["incorrect_card_details", "incorrect card details"],
  },
  {
    code: "authentication_failed",
    label: "Authentication Failed",
    phrases: ["authentication_failed", "authentication failed"],
  },
  {
    code: "payment_failed",
    label: "Payment Failed",
    phrases: ["payment_failed", "payment failed", "payment failed", "payment processing failed"],
  },
  {
    code: "transaction_failed",
    label: "Transaction Failed",
    phrases: ["transaction_failed", "transaction failed"],
  },
  {
    code: "transaction_expired",
    label: "Transaction Expired",
    phrases: ["transaction expired", "transaction_expired"],
  },
  {
    code: "server_error",
    label: "Server Error",
    phrases: ["server_error", "internal_error", "server error"],
  },
];

function normalizeCode(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/[\s-]+/g, "_");
}

type MatchedCode = {
  readonly index: number;
  readonly approved: boolean;
  readonly label: string;
};

function earliestMatch(text: string): MatchedCode | undefined {
  const normalized = normalizeCode(text);
  const lower = text.toLowerCase();
  let best: MatchedCode | undefined;

  const consider = (index: number, approved: boolean, label: string) => {
    if (index < 0) return;
    if (!best || index < best.index) {
      best = { index, approved, label };
    }
  };

  for (const entry of approvedCodes) {
    consider(normalized.indexOf(entry.code), true, entry.label);
    for (const phrase of entry.phrases) {
      consider(lower.indexOf(phrase), true, entry.label);
    }
  }
  for (const entry of declinedCodes) {
    consider(normalized.indexOf(entry.code), false, entry.label);
    for (const phrase of entry.phrases) {
      consider(lower.indexOf(phrase), false, entry.label);
    }
  }
  return best;
}

export function classifyMessage(message: string): GateResult {
  const match = earliestMatch(message);
  if (match) {
    return match.approved ? responses.approved(match.label) : responses.declined(match.label);
  }
  const trimmed = message.trim();
  return responses.error(trimmed ? trimmed.slice(0, 200) : "Unclassified response");
}

type ApiBody = {
  readonly action?: unknown;
  readonly data?: { readonly url?: unknown };
  readonly message?: unknown;
  readonly error?: unknown;
};

export function classifyPayment(status: number, body: string): GateResult {
  let parsed: ApiBody;
  try {
    parsed = JSON.parse(body) as ApiBody;
  } catch {
    return responses.error(status >= 400 ? `HTTP ${status}` : "Invalid payment response");
  }

  if (parsed.action !== undefined) {
    const action = typeof parsed.action === "string" ? parsed.action.toLowerCase() : "";
    if (action === "post") {
      return responses.approved("OTP Required");
    }
    const url = typeof parsed.data?.url === "string" ? parsed.data.url : "";
    if (action === "link" || url) {
      return responses.approved("3DS Required");
    }
    return responses.approved("Payment Initiated");
  }

  if (parsed.error !== undefined) {
    const error = parsed.error as { message?: unknown; code?: unknown } | string;
    const message =
      typeof error === "string"
        ? error
        : [String(error?.message ?? ""), String(error?.code ?? "")].filter(Boolean).join(" ");
    return classifyMessage(message || "Payment error");
  }

  const message = typeof parsed.message === "string" ? parsed.message : "";
  if (!message) {
    return responses.error(status >= 400 ? `HTTP ${status}` : "Unclassified response");
  }
  return classifyMessage(message);
}