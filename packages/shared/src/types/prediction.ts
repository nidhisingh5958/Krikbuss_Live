export type PredictionBucket = 'ZERO_TO_FIVE' | 'SIX_TO_TEN' | 'ELEVEN_PLUS';

export interface Prediction {
  id: string;
  userId: string;
  matchId: string;
  inningsNumber: number;
  overNumber: number;
  bucket: PredictionBucket;
  points: number;
  actualBucket: PredictionBucket | null;
  isScored: boolean;
  createdAt: string;
  updatedAt: string;
}
