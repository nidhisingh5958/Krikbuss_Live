import type { NextFunction, Request, Response } from 'express';
import { env } from '../../config/env.js';
import { logger } from '../../config/logger.js';
import { getRedisClient } from '../../infrastructure/redis.js';
import { AppError } from '../../utils/AppError.js';

/**
 * Atomic Redis Lua script: increments counter and sets TTL only when counter == 1,
 * returning `{ count, ttlSeconds }` in a single round-trip so concurrent requests
 * from the same user can NEVER race past the 5-messages-per-10-seconds limit.
 */
const ATOMIC_INCR_EXPIRE_LUA = `
local current = redis.call('INCR', KEYS[1])
if current == 1 then
  redis.call('EXPIRE', KEYS[1], tonumber(ARGV[1]))
end
local ttl = redis.call('TTL', KEYS[1])
return { current, ttl }
`;

export interface ChatRateLimitResult {
  allowed: boolean;
  count: number;
  limit: number;
  remaining: number;
  retryAfterSeconds: number;
}

export async function checkChatRateLimit(
  userId: string,
  options: { maxRequests?: number; windowSeconds?: number } = {},
): Promise<ChatRateLimitResult> {
  const limit = options.maxRequests ?? env.CHAT_RATE_LIMIT_MAX;
  const windowSeconds = options.windowSeconds ?? env.CHAT_RATE_LIMIT_WINDOW_SECONDS;
  const key = `ratelimit:chat:user:${userId}`;

  const redis = getRedisClient();
  if (redis.status === 'wait') {
    await redis.connect();
  }

  const raw = (await redis.eval(ATOMIC_INCR_EXPIRE_LUA, 1, key, String(windowSeconds))) as [
    number,
    number,
  ];
  const count = Number(raw[0]);
  const ttl = Math.max(1, Number(raw[1]));
  const remaining = Math.max(0, limit - count);

  return {
    allowed: count <= limit,
    count,
    limit,
    remaining,
    retryAfterSeconds: ttl,
  };
}

export const chatRateLimiter = async (
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  if (!req.user) {
    next(new AppError('Authentication required', { statusCode: 401, code: 'UNAUTHORIZED' }));
    return;
  }

  try {
    const result = await checkChatRateLimit(req.user.id);
    res.setHeader('X-RateLimit-Limit', String(result.limit));
    res.setHeader('X-RateLimit-Remaining', String(result.remaining));

    if (!result.allowed) {
      res.setHeader('Retry-After', String(result.retryAfterSeconds));
      next(
        new AppError(
          `Slow down! You can send up to ${result.limit} messages every ${env.CHAT_RATE_LIMIT_WINDOW_SECONDS} seconds.`,
          {
            statusCode: 429,
            code: 'RATE_LIMITED',
            details: { retryAfterSeconds: result.retryAfterSeconds },
          },
        ),
      );
      return;
    }

    next();
  } catch (error) {
    logger.warn(
      { err: error instanceof Error ? error.message : 'Unknown error' },
      'Chat rate limiter unavailable; allowing request to proceed',
    );
    next();
  }
};
