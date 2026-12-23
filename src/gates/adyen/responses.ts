import type { GateResponses, GateResult } from "@/models/gate";

export const responses: GateResponses = {
  charged: (response = "Charged £7.96") => ({ response, status: "charged" }),
  approved: (response = "Approved") => ({ response, status: "approved" }),
  declined: (response = "Declined") => ({ response, status: "declined" }),
  error: (response = "Error") => ({ response, status: "error" }),
};

type CodeEntry = {
  readonly label: string;
  readonly phrases: readonly string[];
};

const declinedCodes: readonly CodeEntry[] = [
  {
    label: "Card Declined",
    phrases: ["declined", "refer to issuer", "do not honour", "do not honor"],
  },
  {
    label: "Insufficient Funds",
    phrases: ["insufficient funds", "not enough funds", "insufficient balance"],
  },
  {
    label: "Incorrect CVV",
    phrases: ["incorrect cvv", "invalid cvv", "cvc", "security code is incorrect", "cvv2"],
  },
  {
    label: "Incorrect Zip",
    phrases: ["incorrect zip", "invalid zip", "postal code is incorrect"],
  },
  {
    label: "Incorrect Address",
    phrases: ["address verification failed", "avs", "incorrect address"],
  },
  {
    label: "Transaction Limit Exceeded",
    phrases: ["limit exceeded", "transaction_limit", "velocity limit"],
  },
  {
    label: "Too Many Attempts",
    phrases: ["too many attempts", "rate limit"],
  },
  {
    label: "Expired Card",
    phrases: ["expired card", "expired_card", "card expired"],
  },
  {
    label: "Invalid Card",
    phrases: ["invalid card", "invalid number", "invalid_card_number"],
  },
  {
    label: "Restricted Card",
    phrases: ["restricted card", "restricted_card"],
  },
  {
    label: "Lost or Stolen Card",
    phrases: ["lost card", "stolen card", "lost_or_stolen"],
  },
  {
    label: "Card Not Supported",
    phrases: ["card not supported", "card type not supported", "card type is not supported"],
  },
  {
    label: "Refused",
    phrases: ["refused", "refus", "denied", "rejected", "failed"],
  },
];

const approvedPhrases: readonly string[] = [
  "authorised",
  "authorized",
  "payment successful",
  "success",
  "thank",
  "placed",
];

function normalize(value: string): string {
  return value.trim().toLowerCase().replace(/[\s-]+/g, "_");
}

function findDeclined(value: string): CodeEntry | undefined {
  const normalized = normalize(value);
  const lower = value.toLowerCase();
  return declinedCodes.find(
    (entry) =>
      normalized.includes(normalize(entry.label)) ||
      entry.phrases.some((phrase) => lower.includes(phrase)),
  );
}

function isApproved(value: string): boolean {
  const lower = value.toLowerCase();
  return approvedPhrases.some((phrase) => lower.includes(phrase));
}

export function classifyPayment(status: number, body: string): GateResult {
  const trimmed = body.trim();
  let json: Record<string, unknown> | undefined;
  try {
    const parsed = JSON.parse(trimmed) as unknown;
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      json = parsed as Record<string, unknown>;
    }
  } catch {
    json = undefined;
  }
  const message = json && typeof json.message === "string" ? json.message.trim() : "";
  if (message) {
    if (/3d\s?secure|challenge|authenticat|redirect|verify/i.test(message)) {
      return responses.approved("3DS Required");
    }
    if (isApproved(message)) {
      return responses.charged();
    }
    const declined = findDeclined(message);
    if (declined) {
      return responses.declined(declined.label);
    }
    return responses.declined(message);
  }
  if (status >= 400) {
    if (status === 401 || status === 403) {
      return responses.declined("Card Declined");
    }
    return responses.error(`Request failed (${status})`);
  }
  if (trimmed === "" || /^"?\d+"?$/.test(trimmed) || json !== undefined) {
    return responses.charged();
  }
  if (isApproved(trimmed)) {
    return responses.charged();
  }
  return responses.declined("Card Declined");
}