import type { GateResponses, GateResult } from "@/models/gate";

export const responses: GateResponses = {
  charged: (response = "Charged ₹2.3") => ({ response, status: "charged" }),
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
    phrases: ["insufficient funds", "insufficient_funds", "not enough funds", "insufficient balance", "insufficient_fund"],
  },
  {
    code: "incorrect_cvv",
    label: "Incorrect CVV",
    phrases: [
      "incorrect cvv",
      "incorrect_cvv",
      "incorrect cvc",
      "incorrect_cvc",
      "invalid cvv",
      "invalid_cvc",
      "cvv mismatch",
      "cvv2_not_allowed",
      "cvv2 not allowed",
      "security code is incorrect",
      "security code is invalid",
    ],
  },
  {
    code: "incorrect_cardholder_name",
    label: "Incorrect Cardholder Name",
    phrases: ["incorrect cardholder name", "incorrect_cardholder_name"],
  },
  {
    code: "incorrect_zip",
    label: "Incorrect Zip",
    phrases: ["incorrect zip", "incorrect_zip", "postal code is incorrect", "zip code is incorrect"],
  },
  {
    code: "incorrect_postal_code",
    label: "Incorrect Postal Code",
    phrases: ["incorrect postal code", "incorrect_postal_code"],
  },
  {
    code: "incorrect_address",
    label: "Incorrect Address",
    phrases: ["incorrect address", "incorrect_address", "address is incorrect"],
  },
  {
    code: "avs_mismatch",
    label: "AVS Mismatch",
    phrases: ["avs mismatch", "billing address didn", "address didn", "address did not match", "address mismatch"],
  },
  {
    code: "balance_insufficient",
    label: "Balance Insufficient",
    phrases: ["balance insufficient", "balance_insufficient"],
  },
];

const declinedCodes: readonly CodeEntry[] = [
  {
    code: "card_declined",
    label: "Card Declined",
    phrases: ["card_declined", "card has been declined", "your card was declined", "card was declined"],
  },
  {
    code: "payment_declined",
    label: "Payment Declined",
    phrases: ["payment_declined", "payment has been declined"],
  },
  {
    code: "do_not_honor",
    label: "Do Not Honor",
    phrases: ["do_not_honor", "do not honor"],
  },
  {
    code: "expired_card",
    label: "Expired Card",
    phrases: ["expired_card", "card_expired", "card has expired"],
  },
  {
    code: "invalid_card_number",
    label: "Invalid Card Number",
    phrases: ["invalid_card_number", "card_number_invalid", "card number is invalid"],
  },
  {
    code: "card_type_invalid",
    label: "Card Type Invalid",
    phrases: ["card_type_invalid", "card type is invalid"],
  },
  {
    code: "card_network_not_enabled",
    label: "Card Network Not Enabled",
    phrases: ["card_network_not_enabled", "card network is not enabled"],
  },
  {
    code: "debit_instrument_blocked",
    label: "Debit Instrument Blocked",
    phrases: ["debit_instrument_blocked", "blocked card"],
  },
  {
    code: "payment_risk_check_failed",
    label: "Payment Risk Check Failed",
    phrases: ["payment_risk_check_failed", "payment declined due to risk checks"],
  },
  {
    code: "transaction_limit_exceeded",
    label: "Transaction Limit Exceeded",
    phrases: ["transaction_limit_exceeded", "transaction limit exceeded"],
  },
  {
    code: "transaction_daily_limit_exceeded",
    label: "Transaction Daily Limit Exceeded",
    phrases: ["transaction_daily_limit_exceeded", "daily transaction limit"],
  },
  {
    code: "transaction_frequency_limit_exceeded",
    label: "Transaction Frequency Limit Exceeded",
    phrases: ["transaction_frequency_limit_exceeded", "frequency limit"],
  },
  {
    code: "international_transaction_not_allowed",
    label: "International Transaction Not Allowed",
    phrases: ["international_transaction_not_allowed", "international transactions are not allowed"],
  },
  {
    code: "payment_cancelled",
    label: "Payment Cancelled",
    phrases: ["payment_cancelled", "payment cancelled"],
  },
  {
    code: "payment_failed",
    label: "Payment Failed",
    phrases: ["payment_failed", "payment processing failed"],
  },
  {
    code: "payment_timed_out",
    label: "Payment Timed Out",
    phrases: ["payment_timed_out", "payment timed out"],
  },
  {
    code: "server_error",
    label: "Server Error",
    phrases: ["server_error", "server error"],
  },
  {
    code: "card_not_enrolled",
    label: "3dsecure is not enabled for the card by the cardholder or the bank/issuer",
    phrases: ["3dsecure is not enabled", "card_not_enrolled", "not enrolled"],
  },
  {
    code: "incorrect_card_details",
    label: "Incorrect Card Details",
    phrases: ["incorrect card details", "incorrect_card_details"],
  },
  {
    code: "incorrect_card_expiry_date",
    label: "Incorrect Card Expiry Date",
    phrases: [
      "incorrect card expiry date",
      "incorrect_card_expiry_date",
      "card expiry is invalid",
      "expiry is invalid",
      "card expiry is incorrect",
      "invalid expiry",
    ],
  },
  {
    code: "authentication_failed",
    label: "Authentication Failed",
    phrases: ["authentication_failed", "authentication failed"],
  },
  {
    code: "incorrect_pin",
    label: "Incorrect PIN",
    phrases: ["incorrect pin", "incorrect_pin"],
  },
  {
    code: "incorrect_otp",
    label: "Incorrect OTP",
    phrases: ["incorrect otp", "incorrect_otp"],
  },
  {
    code: "incorrect_atm_pin",
    label: "Incorrect ATM PIN",
    phrases: ["incorrect atm pin", "incorrect_atm_pin"],
  },
  {
    code: "otp_expired",
    label: "OTP Expired",
    phrases: ["otp_expired", "otp expired"],
  },
  {
    code: "otp_attempts_exceeded",
    label: "OTP Attempts Exceeded",
    phrases: ["otp_attempts_exceeded", "otp attempts exceeded"],
  },
  {
    code: "pin_attempts_exceeded",
    label: "PIN Attempts Exceeded",
    phrases: ["pin_attempts_exceeded", "pin attempts exceeded"],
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
    if (earliestMatch(message)) {
      return classifyMessage(message);
    }
  }
  const human = messages.find((message) => /\s/.test(message) && message.length >= 8);
  const fallback = human ?? messages.join(" ").trim();
  return responses.error(fallback ? fallback.slice(0, 200) : "Unclassified response");
}
