import type { NextFunction, Request, Response } from 'express';
import { env } from '../../../config/env.js';
import { logger } from '../../../config/logger.js';
import { getRedisClient } from '../../../infrastructure/redis.js';
import { AppError } from '../../../utils/AppError.js';

const ATOMIC_INCR_EXPIRE_LUA = `
local current = redis.call('INCR', KEYS[1])
if current == 1 then
  redis.call('EXPIRE', KEYS[1], tonumber(ARGV[1]))
end
local ttl = redis.call('TTL', KEYS[1])
return { current, ttl }
`;

async function hitCounter(
  key: string,
  limit: number,
  windowSeconds: number,
): Promise<{ allowed: boolean; remaining: number; retryAfterSeconds: number }> {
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
  return {
    allowed: count <= limit,
    remaining: Math.max(0, limit - count),
    retryAfterSeconds: ttl,
  };
}

export const askMatchRateLimiter = async (
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  if (!req.user) {
    next(new AppError('Authentication required', { statusCode: 401, code: 'UNAUTHORIZED' }));
    return;
  }

  const limit = env.ASK_RATE_LIMIT_MAX;
  const windowSeconds = env.ASK_RATE_LIMIT_WINDOW_SECONDS;
  const ip = req.ip || 'unknown';

  try {
    const [userRes, ipRes] = await Promise.all([
      hitCounter(`ratelimit:ask:user:${req.user.id}`, limit, windowSeconds),
      hitCounter(`ratelimit:ask:ip:${ip}`, limit * 2, windowSeconds),
    ]);

    res.setHeader('X-RateLimit-Limit', String(limit));
    res.setHeader('X-RateLimit-Remaining', String(Math.min(userRes.remaining, ipRes.remaining)));

    if (!userRes.allowed || !ipRes.allowed) {
      const retryAfter = Math.max(userRes.retryAfterSeconds, ipRes.retryAfterSeconds);
      res.setHeader('Retry-After', String(retryAfter));
      next(
        new AppError(
          `Rate limit exceeded. You can ask up to ${limit} questions per ${windowSeconds} seconds.`,
          {
            statusCode: 429,
            code: 'RATE_LIMITED',
            details: { retryAfterSeconds: retryAfter },
          },
        ),
      );
      return;
    }

    next();
  } catch (error) {
    logger.warn(
      { err: error instanceof Error ? error.message : 'Unknown error' },
      'Ask Match rate limiter unavailable; allowing request to proceed',
    );
    next();
  }
};
