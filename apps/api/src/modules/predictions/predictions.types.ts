import type { PredictionBucketLabel, PredictionOutcome, PredictionStatus } from '@krikbuzz/shared';

export type PredictionLockedEvent = {
  type: 'prediction.locked';
  matchId: string;
  cycleId: string;
  innings: number;
  over: number; // 1-indexed public over number
};

export type PredictionOverScoredEvent = {
  type: 'prediction.over_scored';
  matchId: string;
  cycleId: string;
  innings: number;
  over: number; // 1-indexed public over number
  actualRuns: number;
  actualBucket: PredictionBucketLabel;
};

export type LeaderboardUpdatedEvent = {
  type: 'leaderboard.updated';
  matchId: string;
  cycleId: string;
};

export type PredictionDomainEvent =
  PredictionLockedEvent | PredictionOverScoredEvent | LeaderboardUpdatedEvent;

export interface OverScoringResult {
  inningsId: string;
  inningsNumber: number;
  over: number; // 1-indexed
  actualRuns: number;
  actualBucket: PredictionBucketLabel;
  scoredCount: number;
}

export interface LockOverResult {
  lockedCount: number;
  over: number; // 1-indexed
  inningsNumber: number;
}

export type { PredictionBucketLabel, PredictionOutcome, PredictionStatus };
