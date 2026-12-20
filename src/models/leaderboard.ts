export type LeaderEntry = {
  readonly rank: number;
  readonly telegramId: string;
  readonly name: string;
  readonly username: string | null;
  readonly hits: number;
  readonly checks: number;
};

export type Leaderboard = {
  readonly scope: "all" | "daily";
  readonly generatedAt: string;
  readonly entries: readonly LeaderEntry[];
  readonly totalParticipants: number;
};

export type DailyWinner = {
  readonly telegramId: string;
  readonly name: string;
  readonly username: string | null;
  readonly hits: number;
} | null;
