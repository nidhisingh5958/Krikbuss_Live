import type { AuthResponse, AuthUser, CurrentUserResponse, UserRole } from '@krikbuzz/shared';

export const AUTH_COOKIE_NAME = 'krikbuzz_token';

export interface AuthenticatedContext {
  user: AuthUser;
  tokenJti: string;
  tokenExp?: number;
}

export type { AuthResponse, AuthUser, CurrentUserResponse, UserRole };
