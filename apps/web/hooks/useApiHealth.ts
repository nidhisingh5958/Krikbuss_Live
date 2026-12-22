'use client';

import { useQuery } from '@tanstack/react-query';
import { fetchApiHealth } from '@/services/health';

export function useApiHealth() {
  return useQuery({
    queryKey: ['api-health'],
    queryFn: ({ signal }) => fetchApiHealth(signal),
    retry: 1,
    refetchInterval: 30_000,
    staleTime: 10_000,
  });
}
