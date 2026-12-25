import { Queue } from 'bullmq';
import { Redis } from 'ioredis';
import { env } from '../../../config/env.js';
import { logger } from '../../../config/logger.js';

export const COMMENTARY_QUEUE_NAME = 'krikbuzz-commentary';

export interface CommentaryJobData {
  ballId: string;
  matchId: string;
  cycleId: string | null;
  ballSeq: number;
}

let queueRedis: Redis | null = null;
let commentaryQueue: Queue<CommentaryJobData> | null = null;

export function createBullMqRedisConnection(): Redis {
  return new Redis(env.REDIS_URL, {
    maxRetriesPerRequest: null,
    enableReadyCheck: false,
    lazyConnect: false,
    retryStrategy(times) {
      return Math.min(times * 300, 3000);
    },
  });
}

export function getCommentaryQueue(): Queue<CommentaryJobData> {
  if (!commentaryQueue) {
    queueRedis = createBullMqRedisConnection();
    queueRedis.on('error', (err) => {
      logger.warn({ err: err.message }, 'BullMQ commentary queue Redis error');
    });

    commentaryQueue = new Queue<CommentaryJobData>(COMMENTARY_QUEUE_NAME, {
      connection: queueRedis,
      defaultJobOptions: {
        attempts: env.AI_COMMENTARY_MAX_RETRIES,
        backoff: {
          type: 'exponential',
          delay: 1_000,
        },
        removeOnComplete: { count: 200 },
        removeOnFail: { count: 500 },
      },
    });
  }

  return commentaryQueue;
}

/**
 * Enqueues a commentary job after ball persistence succeeds.
 * Uses a deterministic jobId per ballId for BullMQ-level idempotency.
 * Never throws into the ball persistence or simulator path.
 */
export async function enqueueCommentaryJob(data: CommentaryJobData): Promise<boolean> {
  try {
    const queue = getCommentaryQueue();
    await queue.add('generate-ball-commentary', data, {
      jobId: `commentary-${data.ballId}`,
    });
    return true;
  } catch (error) {
    logger.warn(
      {
        ballId: data.ballId,
        matchId: data.matchId,
        ballSeq: data.ballSeq,
        err: error instanceof Error ? error.message : 'Unknown error',
      },
      'Failed to enqueue commentary job; DB outbox sweeper will retry',
    );
    return false;
  }
}

export async function closeCommentaryQueue(): Promise<void> {
  const q = commentaryQueue;
  const r = queueRedis;
  commentaryQueue = null;
  queueRedis = null;

  if (q) {
    try {
      await q.close();
    } catch {
      // Ignore close errors during shutdown.
    }
  }
  if (r) {
    try {
      await r.quit();
    } catch {
      r.disconnect();
    }
  }
}
