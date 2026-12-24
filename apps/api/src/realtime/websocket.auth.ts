import type { IncomingMessage } from 'node:http';
import type { UserRole } from '@krikbuzz/shared';
import { env } from '../config/env.js';
import { prisma } from '../infrastructure/prisma.js';
import { AUTH_COOKIE_NAME } from '../modules/auth/auth.types.js';
import { isTokenRevoked, verifyAuthToken } from '../modules/auth/jwt.service.js';
import { consumeWsTicket } from '../modules/auth/ws-ticket.service.js';

export interface WsAuthResult {
  allowed: boolean;
  userId: string | null;
  role: UserRole | null;
  reason?: string;
}

function parseCookies(cookieHeader: string | undefined): Record<string, string> {
  const result: Record<string, string> = {};
  if (!cookieHeader) {
    return result;
  }
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const key = part.slice(0, idx).trim();
    const rawValue = part.slice(idx + 1).trim();
    try {
      result[key] = decodeURIComponent(rawValue);
    } catch {
      result[key] = rawValue;
    }
  }
  return result;
}

export function isOriginAllowed(req: IncomingMessage): boolean {
  const origin = req.headers.origin;
  if (!origin) {
    // Allow non-browser clients (CLI, load tests, mobile apps) without an Origin header.
    return true;
  }

  try {
    const allowedOrigin = new URL(env.WEB_URL).origin;
    const requestOrigin = new URL(origin).origin;
    return requestOrigin === allowedOrigin;
  } catch {
    return false;
  }
}

export function extractClientIp(req: IncomingMessage): string {
  const forwarded = req.headers['x-forwarded-for'];
  if (typeof forwarded === 'string' && forwarded.trim().length > 0) {
    return forwarded.split(',')[0]!.trim();
  }
  return req.socket.remoteAddress || 'unknown';
}

/**
 * Authenticates WebSocket upgrades without ever trusting client-supplied user IDs or roles.
 *
 * Public read-only live match policy:
 * - Anonymous viewers may connect to watch public match feeds.
 * - If a short-lived ticket (?ticket=...) OR HttpOnly auth cookie OR Authorization header
 *   is supplied, it MUST be valid and active; invalid/expired credentials are rejected.
 */
export async function authenticateWsUpgrade(
  req: IncomingMessage,
  ticket?: string,
): Promise<WsAuthResult> {
  // 1. Prefer short-lived single-use ticket (avoids long-lived JWTs in URLs).
  if (ticket) {
    const payload = await consumeWsTicket(ticket);
    if (!payload) {
      return {
        allowed: false,
        userId: null,
        role: null,
        reason: 'Invalid or expired WebSocket ticket',
      };
    }
    const dbUser = await prisma.user.findUnique({
      where: { id: payload.userId },
      select: { id: true, role: true, isActive: true },
    });
    if (!dbUser || !dbUser.isActive) {
      return {
        allowed: false,
        userId: null,
        role: null,
        reason: 'Account is unavailable or disabled',
      };
    }
    return { allowed: true, userId: dbUser.id, role: dbUser.role };
  }

  // 2. Check Authorization Bearer header or HttpOnly session cookie.
  let token: string | null = null;
  const authHeader = req.headers.authorization;
  if (typeof authHeader === 'string' && authHeader.trim().length > 0) {
    const parts = authHeader.trim().split(/\s+/);
    if (parts.length !== 2 || parts[0]?.toLowerCase() !== 'bearer' || !parts[1]) {
      return { allowed: false, userId: null, role: null, reason: 'Malformed Authorization header' };
    }
    token = parts[1];
  } else {
    const cookies = parseCookies(req.headers.cookie);
    if (cookies[AUTH_COOKIE_NAME]) {
      token = cookies[AUTH_COOKIE_NAME];
    }
  }

  // Public anonymous read-only viewer when no credentials were supplied.
  if (!token) {
    return { allowed: true, userId: null, role: null };
  }

  try {
    const payload = verifyAuthToken(token);
    if (await isTokenRevoked(payload.jti)) {
      return {
        allowed: false,
        userId: null,
        role: null,
        reason: 'Authentication token has been revoked',
      };
    }
    const dbUser = await prisma.user.findUnique({
      where: { id: payload.sub },
      select: { id: true, role: true, isActive: true },
    });
    if (!dbUser || !dbUser.isActive) {
      return {
        allowed: false,
        userId: null,
        role: null,
        reason: 'Account is unavailable or disabled',
      };
    }
    return { allowed: true, userId: dbUser.id, role: dbUser.role };
  } catch {
    return {
      allowed: false,
      userId: null,
      role: null,
      reason: 'Invalid or expired authentication token',
    };
  }
}
