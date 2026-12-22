import type { NextFunction, Request, Response } from 'express';
import { env } from '../config/env.js';
import { logger } from '../config/logger.js';
import { getRedisClient } from '../infrastructure/redis.js';
import { AppError } from '../utils/AppError.js';

interface RateLimitOptions {
  scope: string;
  windowSeconds: number;
  maxRequests: number;
  skipInTest?: boolean;
}

export function createRateLimiter(options: RateLimitOptions) {
  const { scope, windowSeconds, maxRequests, skipInTest = true } = options;

  return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    if (skipInTest && env.NODE_ENV === 'test') {
      next();
      return;
    }

    const clientIp = req.ip || req.socket.remoteAddress || 'unknown';
    const key = `ratelimit:${scope}:${clientIp}`;

    try {
      const redis = getRedisClient();
      if (redis.status === 'wait') {
        await redis.connect();
      }

      const count = await redis.incr(key);
      if (count === 1) {
        await redis.expire(key, windowSeconds);
      }

      const remaining = Math.max(0, maxRequests - count);
      res.setHeader('X-RateLimit-Limit', String(maxRequests));
      res.setHeader('X-RateLimit-Remaining', String(remaining));

      if (count > maxRequests) {
        const ttl = await redis.ttl(key);
        res.setHeader('Retry-After', String(Math.max(1, ttl)));
        next(
          new AppError('Too many requests. Please try again later.', {
            statusCode: 429,
            code: 'RATE_LIMITED',
          }),
        );
        return;
      }

      next();
    } catch (error) {
      logger.warn(
        { err: error instanceof Error ? error.message : 'Unknown error', scope },
        'Rate limiter unavailable; allowing request to proceed',
      );
      next();
    }
  };
}

export const signupRateLimiter = createRateLimiter({
  scope: 'auth:signup',
  windowSeconds: 15 * 60,
  maxRequests: 5,
});

export const loginRateLimiter = createRateLimiter({
  scope: 'auth:login',
  windowSeconds: 15 * 60,
  maxRequests: 10,
});
