import crypto from 'node:crypto';
import jwt, { type SignOptions } from 'jsonwebtoken';
import type { JwtPayload, UserRole } from '@krikbuzz/shared';
import { env } from '../../config/env.js';
import { logger } from '../../config/logger.js';
import { getRedisClient } from '../../infrastructure/redis.js';
import { AppError } from '../../utils/AppError.js';

const REVOKED_KEY_PREFIX = 'auth:revoked:';

export interface SignedToken {
  token: string;
  jti: string;
  expiresInMs: number;
}

function parseExpiresInToMs(expiresIn: string): number {
  const match = /^(\d+)([smhd])$/.exec(expiresIn.trim());
  if (!match) {
    return 7 * 24 * 60 * 60 * 1000;
  }
  const amount = Number(match[1]);
  const unit = match[2];
  switch (unit) {
    case 's':
      return amount * 1000;
    case 'm':
      return amount * 60 * 1000;
    case 'h':
      return amount * 60 * 60 * 1000;
    case 'd':
      return amount * 24 * 60 * 60 * 1000;
    default:
      return 7 * 24 * 60 * 60 * 1000;
  }
}

export function signAuthToken(userId: string, role: UserRole): SignedToken {
  const jti = crypto.randomUUID();
  const expiresIn = env.JWT_EXPIRES_IN as SignOptions['expiresIn'];

  const token = jwt.sign({ sub: userId, role, jti }, env.JWT_SECRET, {
    algorithm: 'HS256',
    expiresIn,
  });

  return {
    token,
    jti,
    expiresInMs: parseExpiresInToMs(env.JWT_EXPIRES_IN),
  };
}

export function verifyAuthToken(token: string): JwtPayload {
  try {
    const decoded = jwt.verify(token, env.JWT_SECRET, {
      algorithms: ['HS256'],
    });

    if (
      typeof decoded !== 'object' ||
      decoded === null ||
      typeof decoded.sub !== 'string' ||
      typeof decoded.jti !== 'string' ||
      (decoded.role !== 'FAN' && decoded.role !== 'ADMIN')
    ) {
      throw new AppError('Invalid authentication token', {
        statusCode: 401,
        code: 'UNAUTHORIZED',
      });
    }

    return {
      sub: decoded.sub,
      role: decoded.role,
      jti: decoded.jti,
      iat: typeof decoded.iat === 'number' ? decoded.iat : undefined,
      exp: typeof decoded.exp === 'number' ? decoded.exp : undefined,
    };
  } catch (error) {
    if (error instanceof AppError) {
      throw error;
    }
    throw new AppError('Invalid or expired authentication token', {
      statusCode: 401,
      code: 'UNAUTHORIZED',
    });
  }
}

export async function revokeToken(jti: string, expUnixSeconds?: number): Promise<void> {
  const nowSeconds = Math.floor(Date.now() / 1000);
  const ttlSeconds = expUnixSeconds ? Math.max(1, expUnixSeconds - nowSeconds) : 7 * 24 * 60 * 60;

  try {
    const redis = getRedisClient();
    if (redis.status === 'wait') {
      await redis.connect();
    }
    await redis.set(`${REVOKED_KEY_PREFIX}${jti}`, '1', 'EX', ttlSeconds);
  } catch (error) {
    logger.warn(
      { err: error instanceof Error ? error.message : 'Unknown error' },
      'Unable to persist JWT revocation in Redis',
    );
  }
}

export async function isTokenRevoked(jti: string): Promise<boolean> {
  try {
    const redis = getRedisClient();
    if (redis.status === 'wait') {
      await redis.connect();
    }
    const exists = await redis.exists(`${REVOKED_KEY_PREFIX}${jti}`);
    return exists === 1;
  } catch (error) {
    logger.warn(
      { err: error instanceof Error ? error.message : 'Unknown error' },
      'Unable to verify JWT revocation status in Redis',
    );
    return false;
  }
}
