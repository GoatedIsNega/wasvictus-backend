import type { GateResponses, GateResult } from "@/models/gate";

export const responses: GateResponses = {
  charged: (response = "Charged £0.00") => ({ response, status: "charged" }),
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
    phrases: ["insufficient_funds", "insufficient funds", "not enough funds"],
  },
  {
    code: "invalid_cvv",
    label: "Invalid CVV",
    phrases: ["invalid_cvv", "invalid cvv", "cvv is invalid", "incorrect cvv"],
  },
  {
    code: "invalid_phone",
    label: "Invalid Phone",
    phrases: ["invalid_phone", "invalid phone", "phone number is not on file"],
  },
  {
    code: "invalid_pin",
    label: "Invalid PIN",
    phrases: ["invalid_pin", "invalid pin", "pin is incorrect"],
  },
  {
    code: "withdrawal_limit_exceeded",
    label: "Withdrawal Limit Exceeded",
    phrases: ["withdrawal_limit_exceeded", "withdrawal limit"],
  },
  {
    code: "withdrawal_frequency_exceeded",
    label: "Withdrawal Frequency Exceeded",
    phrases: ["withdrawal_frequency_exceeded", "withdrawal frequency"],
  },
  {
    code: "pin_try_exceeded",
    label: "PIN Try Exceeded",
    phrases: ["pin_try_exceeded", "pin attempts"],
  },
  {
    code: "pin_required",
    label: "PIN Required",
    phrases: ["pin_required", "pin is required"],
  },
  {
    code: "invalid_address",
    label: "Invalid Address",
    phrases: ["invalid_address", "invalid address", "billing address is invalid"],
  },
  {
    code: "authentication_required",
    label: "Authentication Required",
    phrases: [
      "authentication_required",
      "authentication required",
      "3ds_challenge",
      "three_ds",
      "challenge required",
    ],
  },
  {
    code: "transaction_not_allowed_for_cardholder",
    label: "Transaction Not Allowed",
    phrases: [
      "transaction_not_allowed_for_cardholder",
      "transaction_not_allowed",
      "transaction is not allowed",
      "cardholder",
    ],
  },
  {
    code: "restricted_card",
    label: "Restricted Card",
    phrases: ["restricted_card", "restricted card", "restriction on the card"],
  },
  {
    code: "invalid_merchant",
    label: "Invalid Merchant",
    phrases: ["invalid_merchant", "invalid merchant", "not supported on the cardholder"],
  },
  {
    code: "currency_not_supported",
    label: "Currency Not Supported",
    phrases: ["currency_not_supported", "currency not supported"],
  },
  {
    code: "card_not_enrolled_to_three_ds",
    label: "Card Not Enrolled To 3DS",
    phrases: ["card_not_enrolled_to_three_ds", "not enrolled in 3ds"],
  },
  {
    code: "no_common_supported_three_ds_version",
    label: "No Common 3DS Version",
    phrases: ["no_common_supported_three_ds_version", "no common supported 3ds"],
  },
  {
    code: "issuer_not_available",
    label: "Issuer Not Available",
    phrases: ["issuer_not_available", "issuer is currently unavailable"],
  },
  {
    code: "technical_error",
    label: "Technical Error",
    phrases: ["technical_error", "technical error"],
  },
];

const declinedCodes: readonly CodeEntry[] = [
  {
    code: "do_not_honour",
    label: "Do Not Honour",
    phrases: ["do_not_honour", "do not honour", "do not honor"],
  },
  {
    code: "expired_card",
    label: "Expired Card",
    phrases: ["expired_card", "expired card", "card has expired"],
  },
  {
    code: "invalid_card",
    label: "Invalid Card",
    phrases: ["invalid_card", "invalid card", "card number is invalid"],
  },
  {
    code: "invalid_expiry",
    label: "Invalid Expiry",
    phrases: ["invalid_expiry", "invalid expiry", "expiration date is invalid"],
  },
  {
    code: "invalid_account",
    label: "Invalid Account",
    phrases: ["invalid_account", "invalid account"],
  },
  {
    code: "pick_up_card",
    label: "Pick Up Card",
    phrases: ["pick_up_card", "pick up card"],
  },
  {
    code: "lost_card",
    label: "Lost Card",
    phrases: ["lost_card", "lost card"],
  },
  {
    code: "stolen_card",
    label: "Stolen Card",
    phrases: ["stolen_card", "stolen card"],
  },
  {
    code: "suspected_fraud",
    label: "Suspected Fraud",
    phrases: ["suspected_fraud", "suspected fraud", "fraud"],
  },
  {
    code: "high_risk",
    label: "High Risk",
    phrases: ["high_risk", "high risk"],
  },
  {
    code: "issuer_decline",
    label: "Issuer Decline",
    phrases: ["issuer_decline", "issuer decline", "issuer has declined"],
  },
  {
    code: "rejected_by_customer",
    label: "Rejected By Customer",
    phrases: ["rejected_by_customer", "rejected by the cardholder"],
  },
  {
    code: "3ds_challenge_failed",
    label: "3DS Challenge Failed",
    phrases: ["3ds_challenge_failed", "3ds challenge failed"],
  },
  {
    code: "3ds_challenge_abandoned",
    label: "3DS Challenge Abandoned",
    phrases: ["3ds_challenge_abandoned", "3ds challenge abandoned"],
  },
  {
    code: "3ds_challenge_failed_manually",
    label: "3DS Challenge Failed Manually",
    phrases: ["3ds_challenge_failed_manually", "failed the 3ds challenge manually"],
  },
  {
    code: "customer_challenge_failed",
    label: "Customer Challenge Failed",
    phrases: ["customer_challenge_failed", "failed the 3ds challenge"],
  },
  {
    code: "customer_challenge_abandoned",
    label: "Customer Challenge Abandoned",
    phrases: ["customer_challenge_abandoned", "abandoned the 3ds challenge"],
  },
  {
    code: "cardholder_name_missing",
    label: "Cardholder Name Missing",
    phrases: ["cardholder_name_missing", "cardholder name is missing"],
  },
  {
    code: "unknown_card",
    label: "Unknown Card",
    phrases: ["unknown_card", "unknown card", "card can't be identified"],
  },
  {
    code: "invalid_amount",
    label: "Invalid Amount",
    phrases: ["invalid_amount", "invalid amount"],
  },
  {
    code: "invalid_email",
    label: "Invalid Email",
    phrases: ["invalid_email", "invalid email"],
  },
  {
    code: "invalid_country",
    label: "Invalid Country",
    phrases: ["invalid_country", "invalid country"],
  },
  {
    code: "invalid_transaction",
    label: "Invalid Transaction",
    phrases: ["invalid_transaction", "invalid transaction"],
  },
  {
    code: "no_such_issuer",
    label: "No Such Issuer",
    phrases: ["no_such_issuer", "issuer does not exist"],
  },
  {
    code: "new_card_not_unblocked",
    label: "New Card Not Unblocked",
    phrases: ["new_card_not_unblocked", "not been unblocked"],
  },
  {
    code: "security_violation",
    label: "Security Violation",
    phrases: ["security_violation", "security protocols"],
  },
  {
    code: "law_violation",
    label: "Law Violation",
    phrases: ["law_violation", "legal regulations"],
  },
  {
    code: "payment_attempt_blocked",
    label: "Payment Attempt Blocked",
    phrases: ["payment_attempt_blocked", "payment attempt has been blocked"],
  },
  {
    code: "gambling_blocked",
    label: "Gambling Blocked",
    phrases: ["gambling_blocked", "gambling restriction"],
  },
  {
    code: "merchant_risk_rule_triggered",
    label: "Merchant Risk Rule Triggered",
    phrases: ["merchant_risk_rule_triggered", "risk rule managed by your business"],
  },
  {
    code: "internal_risk_rule_triggered",
    label: "Internal Risk Rule Triggered",
    phrases: ["internal_risk_rule_triggered", "risk rule managed by revolut"],
  },
  {
    code: "customer_verification_failed",
    label: "Customer Verification Failed",
    phrases: ["customer_verification_failed", "customer verification process failed"],
  },
  {
    code: "customer_name_mismatch",
    label: "Customer Name Mismatch",
    phrases: ["customer_name_mismatch", "name provided in the order doesn't match"],
  },
  {
    code: "customer_date_of_birth_mismatch",
    label: "Customer Date Of Birth Mismatch",
    phrases: ["customer_date_of_birth_mismatch", "date of birth provided"],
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

export function classifyReason(reason: string): GateResult {
  const entry = findApprovedCode(reason);
  if (entry) {
    return responses.approved(entry.label);
  }
  const declined = findDeclinedCode(reason);
  if (declined) {
    return responses.declined(declined.label);
  }
  const trimmed = reason.trim();
  return responses.declined(trimmed ? trimmed.slice(0, 200) : "Declined");
}
