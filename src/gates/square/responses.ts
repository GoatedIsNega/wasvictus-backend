import type { GateResponses, GateResult } from "@/models/gate";

export const responses: GateResponses = {
  charged: (response = "Charged $9.99") => ({ response, status: "charged" }),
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
      "not enough funds to cover",
    ],
  },
  {
    code: "cvv_failure",
    label: "CVV Failure",
    phrases: [
      "cvv_failure",
      "verify_cvv_failure",
      "cvv failure",
      "cvv rejected",
      "security code is rejected",
      "security code is incorrect",
      "security code is invalid",
      "wrong security code",
      "incorrect security code",
      "invalid security code",
      "incorrect cvv",
      "invalid cvv",
      "cvv mismatch",
      "cvv2 not allowed",
      "cvv2_not_allowed",
      "cvc is incorrect",
      "cvc is invalid",
      "incorrect cvc",
      "invalid cvc",
    ],
  },
  {
    code: "address_verification_failure",
    label: "Address Verification Failed",
    phrases: [
      "address_verification_failure",
      "verify_avs_failure",
      "address verification failed",
      "avs failed",
      "avs mismatch",
      "postal code is rejected",
      "postal code is incorrect",
      "postal code is invalid",
      "zip code is incorrect",
      "zip code is invalid",
      "incorrect postal code",
      "incorrect zip",
      "invalid_postal_code",
      "invalid postal code",
    ],
  },
  {
    code: "transaction_limit",
    label: "Transaction Limit Exceeded",
    phrases: [
      "transaction_limit",
      "transaction limit",
      "amount_too_high",
      "amount_too_low",
      "amount is too high",
      "amount is too low",
      "exceeds withdrawal",
      "withdrawal limit",
      "limit exceeded",
    ],
  },
  {
    code: "voice_failure",
    label: "Voice Authorization Required",
    phrases: [
      "voice_failure",
      "voice failure",
      "voice authorization",
      "card_declined_call_issuer",
      "call issuer",
      "call your bank",
    ],
  },
  {
    code: "invalid_pin",
    label: "Invalid PIN",
    phrases: [
      "invalid_pin",
      "missing_pin",
      "invalid pin",
      "incorrect pin",
      "wrong pin",
      "pin is wrong",
      "allowable_pin_tries_exceeded",
      "pin tries exceeded",
      "pin attempts",
      "apple_ttp_pin_token",
    ],
  },
  {
    code: "payment_limit_exceeded",
    label: "Payment Limit Exceeded",
    phrases: [
      "payment_limit_exceeded",
      "payment limit exceeded",
      "insufficient_permissions",
      "insufficient permissions",
      "cardholder_insufficient_permissions",
      "cardholder insufficient permissions",
      "card can't be used here",
      "card cannot be used here",
    ],
  },
  {
    code: "verification_required",
    label: "Verification Required",
    phrases: [
      "card_declined_verification_required",
      "verification_required",
      "verification required",
      "additional verification",
      "requires verification",
      "authentication required",
      "requires authentication",
      "3ds",
      "three_d_secure",
      "sca required",
    ],
  },
  {
    code: "card_not_supported",
    label: "Card Not Supported",
    phrases: [
      "card_not_supported",
      "unsupported_card_brand",
      "card not supported",
      "card isn't supported",
      "card is not supported",
      "unsupported card",
      "currency_mismatch",
      "currency mismatch",
    ],
  },
];

const declinedCodes: readonly CodeEntry[] = [
  {
    code: "card_declined",
    label: "Card Declined",
    phrases: [
      "card_declined",
      "card declined",
      "card was declined",
      "your card was declined",
      "generic_decline",
      "generic decline",
      "declined",
      "payment not approved",
      "wasn't approved",
      "wasn&#039;t approved",
      "check your card details",
      "try a different card",
    ],
  },
  {
    code: "do_not_honor",
    label: "Do Not Honor",
    phrases: ["do_not_honor", "do not honor"],
  },
  {
    code: "expired_card",
    label: "Expired Card",
    phrases: [
      "card_expired",
      "expired card",
      "card has expired",
      "expiration_failure",
      "invalid_expiration",
      "invalid_expiration_year",
      "invalid_expiration_date",
      "bad_expiration",
      "expiration date is missing",
      "expiration date is invalid",
      "expired",
    ],
  },
  {
    code: "invalid_card_number",
    label: "Invalid Card Number",
    phrases: [
      "pan_failure",
      "invalid_card",
      "invalid_card_data",
      "invalid card number",
      "card number is invalid",
      "card number is not valid",
      "invalid card data",
      "card can't be validated",
    ],
  },
  {
    code: "pick_up_card",
    label: "Pick Up Card",
    phrases: ["pick up card", "pick_up_card"],
  },
  {
    code: "lost_card",
    label: "Lost Card",
    phrases: ["lost card", "lost_card"],
  },
  {
    code: "stolen_card",
    label: "Stolen Card",
    phrases: ["stolen card", "stolen_card"],
  },
  {
    code: "invalid_account",
    label: "Invalid Account",
    phrases: ["invalid_account", "invalid account", "account not found"],
  },
  {
    code: "card_token_used",
    label: "Card Token Used",
    phrases: [
      "card_token_used",
      "card_token_expired",
      "source_used",
      "source_expired",
      "payment nonce is missing",
      "nonce has expired",
      "already used",
    ],
  },
  {
    code: "account_unusable",
    label: "Account Unusable",
    phrases: ["account_unusable", "account unusable", "buyer_refused_payment", "buyer refused"],
  },
  {
    code: "card_processing_disabled",
    label: "Card Processing Disabled",
    phrases: [
      "card_processing_not_enabled",
      "invalid_location",
      "payment_source_not_enabled",
      "card processing not enabled",
      "not enabled for card processing",
    ],
  },
  {
    code: "reader_declined",
    label: "Reader Declined",
    phrases: [
      "reader_declined",
      "chip_insertion_required",
      "manually_entered_payment_not_supported",
      "unsupported_entry_method",
      "card_presence_required",
      "reader declined",
    ],
  },
];

function normalizeCode(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/[\s-]+/g, "_");
}

function findApprovedCode(text: string): CodeEntry | undefined {
  const normalized = normalizeCode(text);
  const lower = text.toLowerCase();
  return approvedCodes.find(
    (entry) =>
      normalized.includes(entry.code) || entry.phrases.some((phrase) => lower.includes(phrase)),
  );
}

function findDeclinedCode(text: string): CodeEntry | undefined {
  const normalized = normalizeCode(text);
  const lower = text.toLowerCase();
  return declinedCodes.find(
    (entry) =>
      normalized.includes(entry.code) || entry.phrases.some((phrase) => lower.includes(phrase)),
  );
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
  const entry = findApprovedCode(message);
  if (entry) {
    return responses.approved(entry.label);
  }
  const declined = findDeclinedCode(message);
  if (declined) {
    return responses.declined(declined.label);
  }
  const trimmed = message.trim();
  return responses.declined(trimmed ? trimmed.slice(0, 200) : "Declined");
}

export function classifyPayload(payload: unknown): GateResult {
  const messages = extractMessages(payload);
  for (const message of messages) {
    const entry = findApprovedCode(message);
    if (entry) {
      return classifyMessage(message);
    }
  }
  for (const message of messages) {
    const declined = findDeclinedCode(message);
    if (declined) {
      return classifyMessage(message);
    }
  }
  const joined = messages.join(" ");
  return classifyMessage(joined);
}
