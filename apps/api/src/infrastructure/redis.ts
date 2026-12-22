import { Redis } from 'ioredis';
import type { DependencyHealth } from '@krikbuzz/shared';
import { env } from '../config/env.js';
import { logger } from '../config/logger.js';

let redisClient: Redis | null = null;

export const getRedisClient = (): Redis => {
  if (!redisClient) {
    redisClient = new Redis(env.REDIS_URL, {
      lazyConnect: true,
      maxRetriesPerRequest: 2,
      enableReadyCheck: true,
      retryStrategy(times) {
        if (times > 10) {
          return null;
        }
        return Math.min(times * 200, 2000);
      },
    });

    redisClient.on('ready', () => {
      logger.info('Redis client ready');
    });

    redisClient.on('error', (error) => {
      logger.warn({ err: error.message }, 'Redis client error');
    });
  }

  return redisClient;
};

export const connectRedis = async (): Promise<void> => {
  const client = getRedisClient();
  if (client.status === 'wait') {
    await client.connect();
  }
  const pong = await client.ping();
  if (pong !== 'PONG') {
    throw new Error(`Unexpected Redis PING response: ${pong}`);
  }
  logger.info('Redis connection established');
};

export const disconnectRedis = async (): Promise<void> => {
  if (!redisClient) {
    return;
  }

  const client = redisClient;
  redisClient = null;

  try {
    if (client.status === 'ready' || client.status === 'connect') {
      await client.quit();
    } else {
      client.disconnect();
    }
  } catch {
    client.disconnect();
  }

  logger.info('Redis connection closed');
};

export const checkRedisHealth = async (): Promise<DependencyHealth> => {
  const startedAt = Date.now();
  try {
    const client = getRedisClient();
    if (client.status === 'wait') {
      await client.connect();
    }
    const pong = await client.ping();
    if (pong !== 'PONG') {
      throw new Error(`Unexpected PING reply: ${pong}`);
    }
    return {
      status: 'up',
      latencyMs: Date.now() - startedAt,
    };
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Redis connectivity check failed';
    return {
      status: 'down',
      latencyMs: Date.now() - startedAt,
      message,
    };
  }
};
