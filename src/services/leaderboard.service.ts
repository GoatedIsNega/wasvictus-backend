import type { DailyWinner, Leaderboard } from "@/models/leaderboard";
import type { LeaderboardRepository } from "@/repositories/leaderboard.repository";

export type LeaderboardService = {
  readonly allTime: (limit: number) => Promise<Leaderboard>;
  readonly daily: (limit: number) => Promise<Leaderboard>;
  readonly dailyWinner: () => Promise<DailyWinner>;
  readonly rankOf: (telegramId: string) => Promise<number>;
};

const topLimit = 10;

export function createLeaderboardService(repository: LeaderboardRepository): LeaderboardService {
  return {
    async allTime(limit) {
      return repository.allTime(Math.min(limit, topLimit));
    },

    async daily(limit) {
      return repository.daily(Math.min(limit, topLimit));
    },

    async dailyWinner() {
      const board = await repository.daily(1);
      const first = board.entries[0];
      if (!first) {
        return null;
      }
      return {
        telegramId: first.telegramId,
        name: first.name,
        username: first.username,
        hits: first.hits,
      };
    },

    async rankOf(telegramId) {
      return repository.rankOf(telegramId);
    },
  };
}
