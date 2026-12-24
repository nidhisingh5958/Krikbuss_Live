import { Redis, type RedisOptions } from 'ioredis';
import { env } from '../../config/env.js';
import { logger } from '../../config/logger.js';

export const MATCH_BALLS_CHANNEL_PREFIX = 'krikbuzz:match:';
export const MATCH_BALLS_CHANNEL_SUFFIX = ':balls';

export function matchBallsChannel(matchId: string): string {
  return `${MATCH_BALLS_CHANNEL_PREFIX}${matchId}${MATCH_BALLS_CHANNEL_SUFFIX}`;
}

export function extractMatchIdFromChannel(channel: string): string | null {
  if (
    !channel.startsWith(MATCH_BALLS_CHANNEL_PREFIX) ||
    !channel.endsWith(MATCH_BALLS_CHANNEL_SUFFIX)
  ) {
    return null;
  }
  const matchId = channel.slice(
    MATCH_BALLS_CHANNEL_PREFIX.length,
    channel.length - MATCH_BALLS_CHANNEL_SUFFIX.length,
  );
  return matchId.length > 0 ? matchId : null;
}

/**
 * Exponential backoff with jitter (100ms..3000ms) to avoid thundering-herd reconnects.
 */
export function redisRetryStrategy(times: number): number {
  const base = Math.min(2500, 100 * Math.pow(2, Math.min(times, 5)));
  const jitter = Math.floor(Math.random() * 250);
  return base + jitter;
}

export function createManagedRedisClient(role: string, overrides: RedisOptions = {}): Redis {
  const client = new Redis(env.REDIS_URL, {
    lazyConnect: true,
    enableReadyCheck: true,
    maxRetriesPerRequest: role === 'subscriber' ? null : 2,
    retryStrategy: redisRetryStrategy,
    ...overrides,
  });

  client.on('ready', () => {
    logger.info({ role }, 'Redis pub/sub client ready');
  });

  client.on('reconnecting', (delay: number) => {
    logger.warn({ role, delayMs: delay }, 'Redis pub/sub client reconnecting');
  });

  client.on('error', (error) => {
    // Never log connection string / credentials.
    logger.warn({ role, err: error.message }, 'Redis pub/sub client error');
  });

  return client;
}
