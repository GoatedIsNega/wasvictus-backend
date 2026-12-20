export type PlanCode = "free" | "trial" | "pro";

export type Plan = {
  readonly code: PlanCode;
  readonly label: string;
  readonly days: number;
  readonly priceCents: number;
  readonly currency: string;
  readonly unlimited: boolean;
};

export const plans: readonly Plan[] = [
  {
    code: "free",
    label: "Free",
    days: 0,
    priceCents: 0,
    currency: "USD",
    unlimited: false,
  },
  {
    code: "trial",
    label: "Trial",
    days: 7,
    priceCents: 999,
    currency: "USD",
    unlimited: true,
  },
  {
    code: "pro",
    label: "Pro",
    days: 30,
    priceCents: 1999,
    currency: "USD",
    unlimited: true,
  },
];

export const paidPlanCodes: readonly PlanCode[] = ["trial", "pro"];

export type Subscription = {
  readonly plan: string;
  readonly planLabel: string;
  readonly unlimited: boolean;
  readonly active: boolean;
  readonly expiresAt: string | null;
};

export type UserStats = {
  readonly totalChecks: number;
  readonly successfulChecks: number;
  readonly totalHits: number;
  readonly totalDies: number;
  readonly liveHits: number;
  readonly deadHits: number;
  readonly dailyChecks: number;
  readonly dailyHits: number;
  readonly weeklyChecks: number;
  readonly weeklyHits: number;
  readonly lastCheckAt: string | null;
};

const legacyPlanCodes: Readonly<Record<string, PlanCode>> = {
  starter: "trial",
  elite: "pro",
  premium: "pro",
  basic: "trial",
};

export function normalizePlanCode(code: string | null | undefined): PlanCode {
  if (!code) {
    return "free";
  }
  const lower = code.trim().toLowerCase();
  if (lower === "free" || lower === "trial" || lower === "pro") {
    return lower;
  }
  return legacyPlanCodes[lower] ?? "free";
}

export function findPlan(code: string): Plan | undefined {
  const normalized = normalizePlanCode(code);
  return plans.find((plan) => plan.code === normalized);
}

export function isPaidPlan(code: string): boolean {
  return paidPlanCodes.some((paid) => paid === code);
}

export function isPlanActive(code: string, expiresAt: Date | null, now: Date = new Date()): boolean {
  if (code === "free") {
    return true;
  }
  if (!isPaidPlan(code)) {
    return false;
  }
  return expiresAt !== null && expiresAt.getTime() > now.getTime();
}

export function toSubscription(plan: string | null, expiresAt: Date | null): Subscription {
  const code = normalizePlanCode(plan);
  const entry = findPlan(code);
  const active = isPlanActive(code, expiresAt);
  return {
    plan: active ? code : "free",
    planLabel: active ? (entry?.label ?? code) : "Free",
    unlimited: active && (entry?.unlimited ?? false),
    active,
    expiresAt: active && expiresAt ? expiresAt.toISOString() : null,
  };
}
