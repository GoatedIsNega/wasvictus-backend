export type UserProxy = {
  readonly id: number;
  readonly label: string | null;
  readonly host: string;
  readonly port: number;
  readonly username: string | null;
  readonly type: string;
  readonly status: string;
  readonly url: string;
  readonly country: string | null;
  readonly pingMs: number;
  readonly lastChecked: string | null;
  readonly createdAt: string;
};

export type AddProxyInput = {
  readonly userId: number;
  readonly label?: string;
  readonly host: string;
  readonly port: number;
  readonly username?: string;
  readonly password?: string;
  readonly type: string;
};

export type RedeemFailure =
  | "CODE_NOT_FOUND"
  | "CODE_INACTIVE"
  | "CODE_EXPIRED"
  | "CODE_EXHAUSTED"
  | "CODE_ALREADY_USED";

export type RedeemOutcome =
  | { readonly ok: true; readonly plan: string; readonly days: number; readonly expiresAt: string }
  | { readonly ok: false; readonly reason: RedeemFailure };

export type RedeemCode = {
  readonly id: number;
  readonly code: string;
  readonly plan: string;
  readonly days: number;
  readonly maxUses: number;
  readonly usedCount: number;
  readonly isActive: boolean;
  readonly createdAt: string;
};

export type CreateRedeemCodeInput = {
  readonly code: string;
  readonly plan: string;
  readonly days: number;
  readonly maxUses: number;
};

export type NewRedeemCodeInput = {
  readonly plan: string;
  readonly days: number;
  readonly maxUses: number;
};
