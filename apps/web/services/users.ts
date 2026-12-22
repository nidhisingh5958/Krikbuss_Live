import type { User, UserProfileUpdate } from '@krikbuzz/shared';
import { apiFetch } from './api-client';

export function fetchMyProfile(): Promise<{ user: User }> {
  return apiFetch<{ user: User }>('/api/users/me', {
    method: 'GET',
  });
}

export function updateMyProfile(input: UserProfileUpdate): Promise<{ user: User }> {
  return apiFetch<{ user: User }>('/api/users/me', {
    method: 'PATCH',
    body: JSON.stringify(input),
  });
}
