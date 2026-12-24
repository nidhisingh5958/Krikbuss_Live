export type PredictionBucket = 'ZERO_TO_FIVE' | 'SIX_TO_TEN' | 'ELEVEN_PLUS';

export type PredictionBucketLabel = '0-5' | '6-10' | '11+';

export type PredictionStatus = 'PENDING' | 'LOCKED' | 'SCORED' | 'CANCELLED';

export type PredictionOutcome = 'EXACT' | 'ADJACENT' | 'INCORRECT';

export interface PredictionDto {
  id: string;
  userId: string;
  matchId: string;
  cycleId: string;
  cycleNumber: number;
  inningsId: string;
  innings: number;
  over: number;
  bucket: PredictionBucketLabel;
  actualRuns: number | null;
  actualBucket: PredictionBucketLabel | null;
  points: number;
  outcome: PredictionOutcome | null;
  status: PredictionStatus;
  submittedAt: string;
  lockedAt: string | null;
  scoredAt: string | null;
}

export interface SubmitPredictionRequest {
  innings: number;
  over: number;
  bucket: PredictionBucketLabel;
}

export interface SubmitPredictionResponse {
  success: true;
  prediction: {
    id: string;
    matchId: string;
    cycleId: string;
    innings: number;
    over: number;
    bucket: PredictionBucketLabel;
    status: PredictionStatus;
  };
}

export interface PredictionStatusResponse {
  matchId: string;
  cycleId: string | null;
  cycleNumber: number;
  currentInnings: number;
  currentOver: number;
  nextEligibleOver: number | null;
  maxOvers: number;
  isWindowOpen: boolean;
  reasonClosed: string | null;
  hasPredicted: boolean;
  existingPrediction: PredictionDto | null;
  latestScoredPrediction: PredictionDto | null;
  availableBuckets: PredictionBucketLabel[];
}

export interface MyPredictionsResponse {
  matchId: string;
  predictions: PredictionDto[];
  total: number;
  limit: number;
  offset: number;
}

export interface LeaderboardEntry {
  rank: number;
  userId: string;
  displayName: string;
  avatarUrl: string | null;
  totalPoints: number;
  exactPredictions: number;
  adjacentPredictions: number;
  correctPredictions: number;
  totalPredictions: number;
  accuracy: number;
}

export interface LeaderboardResponse {
  scope: 'match' | 'global';
  matchId?: string;
  cycleId?: string | null;
  period: 'all';
  total: number;
  limit: number;
  offset: number;
  entries: LeaderboardEntry[];
  currentUserEntry: LeaderboardEntry | null;
  updatedAt: string;
}

/**
 * Legacy type alias retained for compatibility.
 */
export interface Prediction {
  id: string;
  userId: string;
  matchId: string;
  cycleId: string;
  inningsId: string;
  inningsNumber: number;
  overNumber: number;
  bucket: PredictionBucket;
  actualRuns: number | null;
  points: number;
  actualBucket: PredictionBucket | null;
  status: PredictionStatus;
  isScored: boolean;
  lockedAt: string | null;
  scoredAt: string | null;
  createdAt: string;
  updatedAt: string;
}
