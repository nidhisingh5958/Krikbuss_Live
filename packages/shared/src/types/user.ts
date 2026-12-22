export type UserRole = 'FAN' | 'ADMIN';

/**
 * Safe user shape returned to the owning authenticated user.
 * Never includes passwordHash or internal security secrets.
 */
export interface User {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  avatarUrl: string | null;
  isActive: boolean;
  emailVerified: boolean;
  createdAt: string;
  updatedAt: string;
  lastLoginAt: string | null;
}

/**
 * Minimal authenticated user object returned in auth responses (/signup, /login, /me).
 */
export interface AuthUser {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  avatarUrl?: string | null;
}

/**
 * Public user representation returned on GET /api/users/:id.
 * Intentionally omits email, passwordHash, and security status fields.
 */
export interface PublicUser {
  id: string;
  name: string;
  role: UserRole;
  avatarUrl: string | null;
  createdAt: string;
}

export interface JwtPayload {
  sub: string;
  role: UserRole;
  jti: string;
  iat?: number;
  exp?: number;
}

export interface SignupRequest {
  name: string;
  email: string;
  password: string;
}

export interface LoginRequest {
  email: string;
  password: string;
}

export type AuthRequest = LoginRequest | SignupRequest;

export interface AuthResponse {
  token: string;
  user: AuthUser;
}

export interface CurrentUserResponse {
  user: AuthUser;
}

export interface UserProfileUpdate {
  name?: string;
  avatarUrl?: string | null;
}
