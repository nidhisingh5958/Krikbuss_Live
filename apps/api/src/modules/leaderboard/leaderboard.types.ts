import type { LeaderboardEntry, LeaderboardResponse } from '@krikbuzz/shared';

export interface RawUserAggregate {
  userId: string;
  displayName: string;
  avatarUrl: string | null;
  totalPoints: number;
  exactPredictions: number;
  adjacentPredictions: number;
  totalPredictions: number;
}

export type { LeaderboardEntry, LeaderboardResponse };
