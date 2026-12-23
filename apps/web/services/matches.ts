import type { MatchBallsResponse, MatchDetail, MatchListResponse } from '@krikbuzz/shared';
import { apiFetch } from './api-client';

export function fetchMatches(): Promise<MatchListResponse> {
  return apiFetch<MatchListResponse>('/api/matches', {
    method: 'GET',
  });
}

export function fetchMatchDetail(matchId: string): Promise<MatchDetail> {
  return apiFetch<MatchDetail>(`/api/matches/${encodeURIComponent(matchId)}`, {
    method: 'GET',
  });
}

export function fetchMatchBalls(
  matchId: string,
  since = 0,
  limit = 120,
): Promise<MatchBallsResponse> {
  return apiFetch<MatchBallsResponse>(
    `/api/matches/${encodeURIComponent(matchId)}/balls?since=${since}&limit=${limit}`,
    {
      method: 'GET',
    },
  );
}
