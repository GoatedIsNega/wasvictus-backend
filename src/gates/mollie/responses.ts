import type { GateResponses, GateResult } from "@/models/gate";

export const responses: GateResponses = {
  charged: (response = "Charged $5.00") => ({ response, status: "charged" }),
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
  { code: "pin_change_unblock_request_declined", label: "Pin Change Unblock Request Declined", phrases: ["pin change unblock request declined"] },
  { code: "allowable_number_of_pin_tries_exceeded", label: "Allowable Number Of Pin Tries Exceeded", phrases: ["allowable number of pin tries exceeded"] },
  { code: "exceeds_withdrawal_amount_limit", label: "Exceeds Withdrawal Amount Limit", phrases: ["exceeds withdrawal amount limit", "exceeds_withdrawal"] },
  { code: "exceeds_withdrawal_count_limit", label: "Exceeds Withdrawal Count Limit", phrases: ["exceeds withdrawal count limit", "exceeds_withdrawal"] },
  { code: "decline_for_cvv2_failure", label: "Decline For CVV2 Failure", phrases: ["decline for cvv2 failure", "cvv2 failure"] },
  { code: "missing_cvv2_cvc2", label: "Missing CVV2 CVC2", phrases: ["missing cvv2", "missing_cvv2"] },
  { code: "cvv2_not_allowed", label: "CVV2 Not Allowed", phrases: ["cvv2 not allowed", "cvv2_not_allowed"] },
  { code: "cannot_verify_pin", label: "Cannot Verify Pin", phrases: ["cannot verify pin", "cannot_verify_pin"] },
  { code: "unacceptable_pin", label: "Unacceptable Pin", phrases: ["unacceptable pin", "unacceptable_pin"] },
  { code: "partial_approval", label: "Partial Approval", phrases: ["partial approval", "partial_approval"] },
  { code: "invalid_pin", label: "Invalid Pin", phrases: ["invalid pin", "invalid_pin"] },
  { code: "unsafe_pin", label: "Unsafe Pin", phrases: ["unsafe pin", "unsafe_pin"] },
  { code: "insufficient_funds", label: "Insufficient Funds", phrases: ["insufficient funds", "insufficient_funds", "not enough funds", "insufficient balance"] },
];

type DeclinedCode = {
  readonly code: string;
  readonly label: string;
  readonly phrases: readonly string[];
};

const declinedCodes: readonly DeclinedCode[] = [
  { code: "card_declined", label: "Card Declined", phrases: ["card declined", "card_declined", "your card was declined", "card was declined"] },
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
