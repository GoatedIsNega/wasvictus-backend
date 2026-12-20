import type { GateResponses, GateResult } from "@/models/gate";

export const responses: GateResponses = {
  charged: (response = "Charged $7.99") => ({ response, status: "charged" }),
  approved: (response = "Approved") => ({ response, status: "approved" }),
  declined: (response = "Declined") => ({ response, status: "declined" }),
  error: (response = "Error") => ({ response, status: "error" }),
};

type ApprovedCode = {
  readonly code: string;
  readonly label: string;
  readonly phrases: readonly string[];
};

const approvedCodes: readonly ApprovedCode[] = [
  {
    code: "2060",
    label: "Address Verification And Card Security Code Failed",
    phrases: ["address verification and card security code failed", "avs and cvv", "avs and cvv failed"],
  },
  {
    code: "2059",
    label: "Address Verification Failed",
    phrases: ["address verification failed", "avs failed", "address verification"],
  },
  {
    code: "2010",
    label: "Card Issuer Declined CVV",
    phrases: ["card issuer declined cvv", "declined cvv", "cvv declined"],
  },
  {
    code: "2003",
    label: "Cardholder's Activity Limit Exceeded",
    phrases: ["cardholder's activity limit exceeded", "cardholders activity limit exceeded", "activity limit exceeded"],
  },
  {
    code: "2002",
    label: "Limit Exceeded",
    phrases: ["limit exceeded", "exceeds withdrawal", "withdrawal limit"],
  },
  {
    code: "2001",
    label: "Insufficient Funds",
    phrases: ["insufficient funds", "insufficient_funds", "not enough funds", "insufficient balance"],
  },
  {
    code: "2016",
    label: "Duplicate Transaction",
    phrases: ["duplicate transaction"],
  },
  {
    code: "2011",
    label: "Voice Authorization Required",
    phrases: ["voice authorization required"],
  },
  {
    code: "2103",
    label: "PIN Try Exceeded",
    phrases: ["pin try exceeded", "allowable number of pin tries exceeded"],
  },
  {
    code: "2102",
    label: "Incorrect PIN",
    phrases: ["incorrect pin", "invalid pin", "invalid_pin"],
  },
  {
    code: "2099",
    label: "Cardholder Authentication Required",
    phrases: ["cardholder authentication required", "authentication required", "requires authentication"],
  },
  {
    code: "2101",
    label: "Additional Authorization Required",
    phrases: ["additional authorization required", "additional customer authentication required"],
  },
  {
    code: "avs_mismatch",
    label: "AVS Mismatch",
    phrases: ["avs mismatch", "billing address didn", "address didn", "address did not match", "address mismatch"],
  },
  {
    code: "cvv_mismatch",
    label: "CVV Mismatch",
    phrases: ["cvv mismatch", "cvv2_not_allowed", "cvv2 not allowed", "incorrect cvc", "invalid cvc", "security code is incorrect", "security code is invalid"],
  },
  {
    code: "incorrect_cvc",
    label: "Incorrect CVC",
    phrases: ["incorrect cvc", "incorrect_cvc"],
  },
  {
    code: "invalid_cvc",
    label: "Invalid CVC",
    phrases: ["invalid cvc", "invalid_cvc"],
  },
];

type DeclinedCode = {
  readonly code: string;
  readonly label: string;
  readonly phrases: readonly string[];
  readonly generic?: boolean;
};

const declinedCodes: readonly DeclinedCode[] = [
  {
    code: "card_declined",
    label: "Card Declined",
    phrases: ["card declined", "card_declined", "your card was declined", "card was declined"],
  },
  {
    code: "payee_blocked_transaction",
    label: "Payee Blocked Transaction",
    phrases: ["payee_blocked_transaction", "payee blocked", "2085"],
  },
  {
    code: "account_restricted",
    label: "Account Restricted",
    phrases: ["account is restricted", "account restricted", "restricted or inactive", "is restricted or inactive", "restricted"],
  },
  {
    code: "payer_cannot_pay",
    label: "Payer Cannot Pay",
    phrases: ["payer_cannot_pay", "payer cannot pay"],
  },
  {
    code: "unprocessable_entity",
    label: "Unprocessable Entity",
    phrases: ["unprocessable_entity", "unprocessable entity"],
    generic: true,
  },
  {
    code: "instrument_declined",
    label: "Instrument Declined",
    phrases: ["instrument_declined", "instrument declined"],
  },
  {
    code: "transaction_refused",
    label: "Transaction Refused",
    phrases: ["transaction_refused", "transaction refused"],
  },
  {
    code: "2000",
    label: "Do Not Honor",
    phrases: ["do not honor", "do_not_honor"],
  },
  {
    code: "2004",
    label: "Expired Card",
    phrases: ["expired card", "expired_card"],
  },
  {
    code: "2005",
    label: "Invalid Credit Card Number",
    phrases: ["invalid credit card number", "invalid card number"],
  },
  {
    code: "2012",
    label: "Processor Declined – Possible Lost Card",
    phrases: ["possible lost card", "lost card"],
  },
  {
    code: "2013",
    label: "Processor Declined – Possible Stolen Card",
    phrases: ["possible stolen card", "stolen card"],
  },
  {
    code: "2014",
    label: "Processor Declined – Fraud Suspected",
    phrases: ["fraud suspected", "suspected fraud"],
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

function earliestMatch(text: string, includeGeneric = true): MatchedCode | undefined {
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
    const codeIndex = normalized.indexOf(entry.code);
    consider(codeIndex, true, entry.label);
    for (const phrase of entry.phrases) {
      consider(lower.indexOf(phrase), true, entry.label);
    }
  }
  for (const entry of declinedCodes) {
    if (!includeGeneric && entry.generic) continue;
    const codeIndex = normalized.indexOf(entry.code);
    consider(codeIndex, false, entry.label);
    for (const phrase of entry.phrases) {
      consider(lower.indexOf(phrase), false, entry.label);
    }
  }
  return best;
}

function extractMessages(payload: unknown): string[] {
  const messages: string[] = [];
  const visit = (value: unknown): void => {
    if (typeof value === "string") {
      if (value.trim()) messages.push(value.trim());
      return;
    }
    if (Array.isArray(value)) {
      value.forEach(visit);
      return;
    }
    if (value && typeof value === "object") {
      for (const entry of Object.values(value as Record<string, unknown>)) visit(entry);
    }
  };
  visit(payload);
  return messages;
}

export function classifyMessage(message: string): GateResult {
  const match = earliestMatch(message);
  if (match) {
    return match.approved ? responses.approved(match.label) : responses.declined(match.label);
  }
  const trimmed = message.trim();
  return responses.error(trimmed ? trimmed.slice(0, 200) : "Unclassified response");
}

export function classifyPayload(payload: unknown): GateResult {
  const messages = extractMessages(payload);
  for (const message of messages) {
    const match = earliestMatch(message, false);
    if (match) {
      return match.approved ? responses.approved(match.label) : responses.declined(match.label);
    }
  }
  for (const message of messages) {
    if (earliestMatch(message)) {
      return classifyMessage(message);
    }
  }
  const joined = messages.join(" ").trim();
  return responses.error(joined ? joined.slice(0, 200) : "Unclassified response");
}
