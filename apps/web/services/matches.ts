import type {
  MatchBallsResponse,
  MatchDetail,
  MatchListResponse,
  SimulationAction,
  SimulationControlResponse,
} from '@krikbuzz/shared';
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

export function controlMatchSimulation(
  matchId: string,
  action: SimulationAction,
): Promise<SimulationControlResponse> {
  return apiFetch<SimulationControlResponse>(
    `/api/matches/${encodeURIComponent(matchId)}/simulate`,
    {
      method: 'POST',
      body: JSON.stringify({ action }),
    },
  );
}
