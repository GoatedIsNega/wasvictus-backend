import type { GateResponses, GateResult } from "@/models/gate";

export const responses: GateResponses = {
  charged: (response = "Charged $2.99") => ({ response, status: "charged" }),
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
    code: "authentication_required",
    label: "Authentication Required",
    phrases: ["authentication required", "requires authentication", "authentication is required"],
  },
  {
    code: "insufficient_funds",
    label: "Insufficient Funds",
    phrases: ["insufficient funds", "insufficient_funds", "not enough funds", "insufficient balance"],
  },
  {
    code: "balance_insufficient",
    label: "Balance Insufficient",
    phrases: ["balance insufficient", "balance_insufficient", "insufficient balance"],
  },
  {
    code: "incorrect_cvc",
    label: "Incorrect CVC",
    phrases: ["incorrect cvc", "incorrect_cvc", "security code is incorrect", "cvc is incorrect"],
  },
  {
    code: "invalid_cvc",
    label: "Invalid CVC",
    phrases: ["invalid cvc", "invalid_cvc", "security code is invalid", "cvc is invalid"],
  },
  {
    code: "incorrect_zip",
    label: "Incorrect Zip",
    phrases: ["incorrect zip", "incorrect_zip", "postal code is incorrect", "zip code is incorrect"],
  },
  {
    code: "incorrect_postal_code",
    label: "Incorrect Postal Code",
    phrases: ["incorrect postal code", "incorrect_postal_code", "postal code is incorrect"],
  },
  {
    code: "incorrect_address",
    label: "Incorrect Address",
    phrases: ["incorrect address", "incorrect_address", "address is incorrect"],
  },
];

type DeclinedCode = {
  readonly code: string;
  readonly label: string;
  readonly phrases: readonly string[];
};

const declinedCodes: readonly DeclinedCode[] = [
  {
    code: "incorrect_number",
    label: "Incorrect Card Number",
    phrases: [
      "incorrect number",
      "card number is incorrect",
      "number is incorrect",
      "incorrect card number",
    ],
  },
  {
    code: "invalid_number",
    label: "Invalid Card Number",
    phrases: [
      "invalid number",
      "card number is invalid",
      "number is invalid",
      "invalid card number",
    ],
  },
  {
    code: "card_declined",
    label: "Card Declined",
    phrases: ["card declined", "card_declined", "your card was declined", "card was declined"],
  },
  {
    code: "payment_not_approved",
    label: "Payment Not Approved",
    phrases: [
      "wasn't approved",
      "wasn&#039;t approved",
      "wasn't approved",
      "payment wasn't approved",
      "check your card details",
    ],
  },
];

function normalizeCode(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/[\s-]+/g, "_");
}

function findApprovedCode(text: string): ApprovedCode | undefined {
  const normalized = normalizeCode(text);
  const lower = text.toLowerCase();
  return approvedCodes.find(
    (entry) =>
      normalized.includes(entry.code) || entry.phrases.some((phrase) => lower.includes(phrase)),
  );
}

function findDeclinedCode(text: string): DeclinedCode | undefined {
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
  return responses.declined();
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
