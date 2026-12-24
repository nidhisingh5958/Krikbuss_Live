import type { LeaderboardResponse } from '@krikbuzz/shared';
import { apiFetch } from './api-client';

export function fetchMatchLeaderboard(
  matchId: string,
  params: { cycleId?: string; limit?: number; offset?: number } = {},
): Promise<LeaderboardResponse> {
  const qs = new URLSearchParams();
  if (params.cycleId) qs.set('cycleId', params.cycleId);
  if (params.limit !== undefined) qs.set('limit', String(params.limit));
  if (params.offset !== undefined) qs.set('offset', String(params.offset));
  const suffix = qs.toString() ? `?${qs.toString()}` : '';
  return apiFetch<LeaderboardResponse>(
    `/api/matches/${encodeURIComponent(matchId)}/leaderboard${suffix}`,
    { method: 'GET' },
  );
}

export function fetchGlobalLeaderboard(
  params: { limit?: number; offset?: number } = {},
): Promise<LeaderboardResponse> {
  const qs = new URLSearchParams();
  if (params.limit !== undefined) qs.set('limit', String(params.limit));
  if (params.offset !== undefined) qs.set('offset', String(params.offset));
  const suffix = qs.toString() ? `?${qs.toString()}` : '';
  return apiFetch<LeaderboardResponse>(`/api/leaderboard${suffix}`, { method: 'GET' });
}
