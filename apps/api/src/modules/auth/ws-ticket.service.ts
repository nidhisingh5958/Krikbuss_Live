import crypto from 'node:crypto';
import type { UserRole } from '@krikbuzz/shared';
import { getRedisClient } from '../../infrastructure/redis.js';
import { logger } from '../../config/logger.js';

const WS_TICKET_PREFIX = 'auth:ws-ticket:';
export const WS_TICKET_TTL_SECONDS = 30;

export interface WsTicketPayload {
  userId: string;
  role: UserRole;
}

/**
 * Issues a short-lived (30s) single-use ticket for browser/client WebSocket
 * authentication so long-lived JWTs never need to be placed in URL query strings.
 */
export async function issueWsTicket(userId: string, role: UserRole): Promise<string> {
  const ticket = crypto.randomBytes(24).toString('base64url');
  const redis = getRedisClient();
  if (redis.status === 'wait') {
    await redis.connect();
  }
  await redis.set(
    `${WS_TICKET_PREFIX}${ticket}`,
    JSON.stringify({ userId, role }),
    'EX',
    WS_TICKET_TTL_SECONDS,
  );
  return ticket;
}

/**
 * Atomically reads and deletes a single-use WS ticket from Redis.
 */
export async function consumeWsTicket(ticket: string): Promise<WsTicketPayload | null> {
  try {
    const redis = getRedisClient();
    if (redis.status === 'wait') {
      await redis.connect();
    }
    const key = `${WS_TICKET_PREFIX}${ticket}`;
    const raw = await redis.getdel(key);
    if (!raw) {
      return null;
    }
    const parsed: unknown = JSON.parse(raw);
    if (
      typeof parsed === 'object' &&
      parsed !== null &&
      typeof (parsed as { userId?: unknown }).userId === 'string' &&
      ((parsed as { role?: unknown }).role === 'FAN' ||
        (parsed as { role?: unknown }).role === 'ADMIN')
    ) {
      return {
        userId: (parsed as { userId: string }).userId,
        role: (parsed as { role: UserRole }).role,
      };
    }
    return null;
  } catch (error) {
    logger.warn(
      { err: error instanceof Error ? error.message : 'Unknown error' },
      'Failed to consume WebSocket ticket',
    );
    return null;
  }
}
