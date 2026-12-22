import { type HealthResponse, healthResponseSchema } from '@krikbuzz/shared';
import { publicEnv } from '@/lib/env';

export async function fetchApiHealth(signal?: AbortSignal): Promise<HealthResponse> {
  const response = await fetch(`${publicEnv.NEXT_PUBLIC_API_URL}/api/health`, {
    method: 'GET',
    headers: { Accept: 'application/json' },
    signal,
    cache: 'no-store',
  });

  if (!response.ok) {
    throw new Error(`Health check returned HTTP ${response.status}`);
  }

  const payload: unknown = await response.json();
  return healthResponseSchema.parse(payload);
}
