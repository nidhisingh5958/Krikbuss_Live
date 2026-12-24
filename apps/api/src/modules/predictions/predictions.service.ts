import type { PredictionStatus } from '@prisma/client';
import type {
  MyPredictionsResponse,
  PredictionStatusResponse,
  SubmitPredictionRequest,
  SubmitPredictionResponse,
} from '@krikbuzz/shared';
import {
  getPredictionStatus,
  getUserPredictionsForMatch,
  submitPredictionTransaction,
} from './predictions.repository.js';

export async function submitPrediction(
  userId: string,
  matchId: string,
  input: SubmitPredictionRequest,
): Promise<SubmitPredictionResponse> {
  return submitPredictionTransaction(userId, matchId, input);
}

export async function fetchPredictionStatus(
  matchId: string,
  userId: string | null,
): Promise<PredictionStatusResponse> {
  return getPredictionStatus(matchId, userId);
}

export async function fetchMyMatchPredictions(params: {
  userId: string;
  matchId: string;
  cycleId?: string;
  innings?: number;
  status?: PredictionStatus;
  limit: number;
  offset: number;
}): Promise<MyPredictionsResponse> {
  return getUserPredictionsForMatch(params);
}
