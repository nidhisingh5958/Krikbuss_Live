import type {
  MyPredictionsResponse,
  PredictionStatusResponse,
  SubmitPredictionRequest,
  SubmitPredictionResponse,
} from '@krikbuzz/shared';
import { apiFetch } from './api-client';

export function fetchPredictionStatus(matchId: string): Promise<PredictionStatusResponse> {
  return apiFetch<PredictionStatusResponse>(
    `/api/matches/${encodeURIComponent(matchId)}/predictions/status`,
    { method: 'GET' },
  );
}

export function submitPredictionApi(
  matchId: string,
  input: SubmitPredictionRequest,
): Promise<SubmitPredictionResponse> {
  return apiFetch<SubmitPredictionResponse>(
    `/api/matches/${encodeURIComponent(matchId)}/predictions`,
    {
      method: 'POST',
      body: JSON.stringify(input),
    },
  );
}

export function fetchMyPredictions(
  matchId: string,
  params: { limit?: number; offset?: number; status?: string; innings?: number } = {},
): Promise<MyPredictionsResponse> {
  const qs = new URLSearchParams();
  if (params.limit !== undefined) qs.set('limit', String(params.limit));
  if (params.offset !== undefined) qs.set('offset', String(params.offset));
  if (params.status) qs.set('status', params.status);
  if (params.innings !== undefined) qs.set('innings', String(params.innings));
  const suffix = qs.toString() ? `?${qs.toString()}` : '';
  return apiFetch<MyPredictionsResponse>(
    `/api/matches/${encodeURIComponent(matchId)}/predictions/me${suffix}`,
    { method: 'GET' },
  );
}
