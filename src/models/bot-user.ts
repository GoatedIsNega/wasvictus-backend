import type { Subscription } from "@/models/subscription";

export type BotUser = {
  readonly id: number;
  readonly telegramId: string;
  readonly username: string | null;
  readonly firstName: string | null;
  readonly lastName: string | null;
  readonly photoUrl: string | null;
  readonly isActive: boolean;
  readonly isBanned: boolean;
  readonly plan: string;
  readonly planExpiresAt: string | null;
  readonly subscription: Subscription;
};

export type RegisterUserInput = {
  readonly telegramId: string;
  readonly username?: string;
  readonly firstName?: string;
  readonly lastName?: string;
  readonly photoUrl?: string;
};

export type BotProfile = {
  readonly user: BotUser;
  readonly stats: UserStatsView;
};

export type UserStatsView = {
  readonly totalChecks: number;
  readonly totalHits: number;
  readonly totalDies: number;
  readonly todayChecks: number;
  readonly todayHits: number;
};
