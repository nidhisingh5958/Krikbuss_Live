import type {
  AuthResponse,
  CurrentUserResponse,
  LoginRequest,
  SignupRequest,
} from '@krikbuzz/shared';
import { apiFetch } from './api-client';

export function signupApi(input: SignupRequest): Promise<AuthResponse> {
  return apiFetch<AuthResponse>('/api/auth/signup', {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export function loginApi(input: LoginRequest): Promise<AuthResponse> {
  return apiFetch<AuthResponse>('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export function getMeApi(): Promise<CurrentUserResponse> {
  return apiFetch<CurrentUserResponse>('/api/auth/me', {
    method: 'GET',
  });
}

export function logoutApi(): Promise<{ ok: true; message: string }> {
  return apiFetch<{ ok: true; message: string }>('/api/auth/logout', {
    method: 'POST',
  });
}
