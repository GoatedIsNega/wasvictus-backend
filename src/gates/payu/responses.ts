import type { GateResponses, GateResult } from "@/models/gate";

export const responses: GateResponses = {
  charged: (response = "Charged ₹399") => ({ response, status: "charged" }),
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
      "not sufficient",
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
      "cvv2 not allowed",
      "cvv2_not_allowed",
      "security code is incorrect",
      "security code is invalid",
      "wrong security code",
      "cvv failure",
      "cvc is incorrect",
      "cvc is invalid",
    ],
  },
  {
    code: "incorrect_zip",
    label: "Incorrect Zip",
    phrases: [
      "incorrect zip",
      "incorrect_zip",
      "invalid zip",
      "postal code is incorrect",
      "zip code is incorrect",
      "incorrect postal code",
      "invalid postal code",
    ],
  },
  {
    code: "incorrect_address",
    label: "Incorrect Address",
    phrases: [
      "incorrect address",
      "incorrect_address",
      "billing address is incorrect",
      "address verification failed",
      "avs mismatch",
      "avs failed",
    ],
  },
  {
    code: "transaction_limit_exceeded",
    label: "Transaction Limit Exceeded",
    phrases: ["transaction limit", "transaction_limit", "limit exceeded", "velocity limit"],
  },
  {
    code: "too_many_attempts",
    label: "Too Many Attempts",
    phrases: ["too many attempts", "too_many_attempts", "velocity"],
  },
];

const declinedCodes: readonly CodeEntry[] = [
  {
    code: "do_not_honor",
    label: "Do Not Honor",
    phrases: ["do not honor", "do not honour", "do_not_honor", "do not honor transaction"],
  },
  {
    code: "pick_up_card",
    label: "Pick Up Card",
    phrases: ["pick up card", "pickup card", "pick_up_card"],
  },
  {
    code: "restricted_card",
    label: "Restricted Card",
    phrases: ["restricted card", "restricted_card"],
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
    code: "card_type_not_supported",
    label: "Card Type Not Supported",
    phrases: ["card type not supported", "card not supported", "card_type_not_supported"],
  },
  {
    code: "expired_card",
    label: "Expired Card",
    phrases: ["expired card", "card expired", "card_expired", "expired_card", "invalid expiry"],
  },
  {
    code: "card_blocked",
    label: "Card Blocked",
    phrases: ["card blocked", "card is blocked", "blocked card", "card_blocked"],
  },
  {
    code: "card_frozen",
    label: "Card Frozen",
    phrases: ["card frozen", "frozen card", "card_frozen"],
  },
  {
    code: "closed_account",
    label: "Closed Account",
    phrases: ["closed account", "closed_account", "account closed"],
  },
  {
    code: "invalid_account",
    label: "Invalid Account",
    phrases: ["invalid account", "invalid_account"],
  },
  {
    code: "transaction_not_permitted",
    label: "Transaction Not Permitted",
    phrases: ["transaction not permitted", "not permitted", "not_permitted"],
  },
  {
    code: "invalid_card_number",
    label: "Invalid Card Number",
    phrases: [
      "invalid card number",
      "invalid card",
      "no such card",
      "card number is invalid",
      "not a valid card",
      "invalid_card_number",
    ],
  },
  {
    code: "authentication_failed",
    label: "Authentication Failed",
    phrases: ["authentication failed", "3ds failed", "three d secure failed", "authentication_failed"],
  },
  {
    code: "risk_denied",
    label: "Risk Service Denied Transaction",
    phrases: ["risk service denied", "risk denied", "risk_action", "risk check failed"],
  },
  {
    code: "fraud_suspected",
    label: "Fraud Suspected",
    phrases: ["fraud", "suspected fraud"],
  },
];

const otpPhrases = [
  "temporary code",
  "one-time code",
  "one time code",
  "verify your identity",
  "enter the code",
  "enter otp",
  "send otp",
  "authentication code",
];

const pendingPhrases = [
  "automated review",
  "pending payment",
  "under review",
  "awaiting confirmation",
];

const failedPhrases = [
  "payment not completed",
  "payment failed",
  "transaction failed",
  "payment was not successful",
  "could not be authenticated",
  "payment gateway seems to be down",
  "something went wrong",
  "unable to process",
  "try again later",
  "technical error",
  "temporarily unavailable",
];

function normalize(value: string): string {
  return value.trim().toLowerCase().replace(/\s+/g, " ");
}

function matchEntry(text: string, entries: readonly CodeEntry[]): CodeEntry | undefined {
  const low = normalize(text);
  for (const entry of entries) {
    if (low.includes(entry.code)) return entry;
    for (const phrase of entry.phrases) {
      if (low.includes(phrase)) return entry;
    }
  }
  return undefined;
}

export function classifyMessage(message: string): GateResult {
  const low = normalize(message);
  if (!low) {
    return responses.error("Empty payment response");
  }
  if (low === "success" || low === "captured" || low === "approved") {
    return responses.charged();
  }
  const approved = matchEntry(low, approvedCodes);
  if (approved) {
    return responses.approved(approved.label);
  }
  const declined = matchEntry(low, declinedCodes);
  if (declined) {
    return responses.declined(declined.label);
  }
  if (otpPhrases.some((phrase) => low.includes(phrase))) {
    return responses.approved("OTP Required");
  }
  if (pendingPhrases.some((phrase) => low.includes(phrase))) {
    return responses.approved("Awaiting Confirmation");
  }
  if (failedPhrases.some((phrase) => low.includes(phrase))) {
    return responses.declined("Payment Declined");
  }
  return responses.error(message.trim().slice(0, 200));
}

type TemplateFields = Map<string, string>;

export function parseTemplate(html: string): TemplateFields {
  const fields: TemplateFields = new Map();
  const patterns = [
    /name="([^"]+)"[^>]*value="([^"]*)"/gi,
    /value="([^"]*)"[^>]*name="([^"]+)"/gi,
  ];
  for (let index = 0; index < patterns.length; index += 1) {
    const pattern = patterns[index] as RegExp;
    let match: RegExpExecArray | null;
    while ((match = pattern.exec(html)) !== null) {
      if (index === 0) {
        const name = match[1] ?? "";
        if (name && !fields.has(name)) fields.set(name, match[2] ?? "");
      } else {
        const name = match[2] ?? "";
        if (name && !fields.has(name)) fields.set(name, match[1] ?? "");
      }
    }
  }
  return fields;
}

export function classifyTemplate(html: string): GateResult {
  const fields = parseTemplate(html);
  const status = normalize(fields.get("status") ?? "");
  if (status === "success" || status === "captured" || status === "approved") {
    return responses.charged();
  }
  if (status === "failed" || status === "failure") {
    const reason =
      fields.get("error_Message") ??
      fields.get("field9") ??
      fields.get("error") ??
      "Payment Declined";
    const classified = classifyMessage(reason);
    if (classified.status !== "error") {
      return classified;
    }
    return responses.declined(reason.trim().slice(0, 160) || "Payment Declined");
  }
  const body = html.replace(/<script[\s\S]*?<\/script>/gi, " ").replace(/<style[\s\S]*?<\/style>/gi, " ");
  const text = body.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
  const reason =
    fields.get("error_Message") ??
    fields.get("field9") ??
    fields.get("field8") ??
    fields.get("error");
  if (reason) {
    const classified = classifyMessage(reason);
    if (classified.status !== "error") {
      return classified;
    }
  }
  return classifyMessage(text.slice(0, 240));
}