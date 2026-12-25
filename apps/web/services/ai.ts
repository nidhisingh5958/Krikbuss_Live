import type {
  AskMatchResponse,
  BallCommentaryResponse,
  CommentaryListResponse,
} from '@krikbuzz/shared';
import { apiFetch } from './api-client';

export function fetchMatchCommentary(
  matchId: string,
  params: { cycleId?: string; sinceSeq?: number; limit?: number } = {},
): Promise<CommentaryListResponse> {
  const qs = new URLSearchParams();
  if (params.cycleId) qs.set('cycleId', params.cycleId);
  if (params.sinceSeq !== undefined) qs.set('sinceSeq', String(params.sinceSeq));
  if (params.limit !== undefined) qs.set('limit', String(params.limit));
  const suffix = qs.toString() ? `?${qs.toString()}` : '';
  return apiFetch<CommentaryListResponse>(
    `/api/matches/${encodeURIComponent(matchId)}/commentary${suffix}`,
    { method: 'GET' },
  );
}

export function fetchBallCommentary(
  matchId: string,
  ballId: string,
): Promise<BallCommentaryResponse> {
  return apiFetch<BallCommentaryResponse>(
    `/api/matches/${encodeURIComponent(matchId)}/balls/${encodeURIComponent(ballId)}/commentary`,
    { method: 'GET' },
  );
}

export function askMatchApi(
  matchId: string,
  question: string,
  cycleId?: string,
): Promise<AskMatchResponse> {
  return apiFetch<AskMatchResponse>(`/api/matches/${encodeURIComponent(matchId)}/ask`, {
    method: 'POST',
    body: JSON.stringify(cycleId ? { question, cycleId } : { question }),
  });
}
