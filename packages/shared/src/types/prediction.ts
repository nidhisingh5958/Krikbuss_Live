export type PredictionBucket =
  | 'DOT'
  | 'SINGLE'
  | 'TWO_OR_THREE'
  | 'FOUR'
  | 'SIX'
  | 'WICKET'
  | 'EXTRA'
  | 'OVER_RUNS_UNDER'
  | 'OVER_RUNS_PAR'
  | 'OVER_RUNS_OVER'
  | 'MATCH_HOME_WIN'
  | 'MATCH_AWAY_WIN'
  | 'MATCH_DRAW_OR_TIE';

export type PredictionStatus = 'OPEN' | 'LOCKED' | 'SETTLED_WON' | 'SETTLED_LOST' | 'VOID';

export interface Prediction {
  id: string;
  userId: string;
  matchId: string;
  inningsId: string | null;
  overNumber: number;
  ballSequence: number | null;
  bucket: PredictionBucket;
  wagerPoints: number;
  awardedPoints: number | null;
  status: PredictionStatus;
  resolvedAt: string | null;
  createdAt: string;
  updatedAt: string;
}
