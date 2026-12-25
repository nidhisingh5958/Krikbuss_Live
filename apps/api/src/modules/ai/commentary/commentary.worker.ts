import { Worker } from 'bullmq';
import type { Redis } from 'ioredis';
import { CommentaryStatus } from '@prisma/client';
import { env } from '../../../config/env.js';
import { logger } from '../../../config/logger.js';
import { prisma } from '../../../infrastructure/prisma.js';
import { aiMetrics } from '../ai.metrics.js';
import { createConfiguredAiProviders } from '../providers/configured-provider.js';
import {
  COMMENTARY_QUEUE_NAME,
  closeCommentaryQueue,
  createBullMqRedisConnection,
  enqueueCommentaryJob,
  type CommentaryJobData,
} from './commentary.queue.js';
import { processCommentaryJob } from './commentary.service.js';

const OUTBOX_SWEEP_INTERVAL_MS = 15_000;
const OUTBOX_STALE_MS = 5_000;

export class CommentaryWorkerManager {
  private worker: Worker<CommentaryJobData> | null = null;
  private workerRedis: Redis | null = null;
  private sweepTimer: ReturnType<typeof setInterval> | null = null;
  private started = false;

  public isEnabled(): boolean {
    if (env.AI_WORKER_ENABLED !== undefined) {
      return env.AI_WORKER_ENABLED;
    }
    return env.NODE_ENV !== 'test';
  }

  public start(): void {
    if (this.started || !this.isEnabled()) {
      return;
    }

    this.workerRedis = createBullMqRedisConnection();
    this.workerRedis.on('error', (err) => {
      logger.warn({ err: err.message }, 'BullMQ commentary worker Redis error');
    });

    this.worker = new Worker<CommentaryJobData>(
      COMMENTARY_QUEUE_NAME,
      async (job) => {
        const providers = createConfiguredAiProviders('commentary');
        if (providers.length === 0) {
          // Leave row as PENDING/FAILED cleanly without crashing worker loop.
          await processCommentaryJob(job.data.ballId, {
            providers: [],
            attemptNumber: job.attemptsMade + 1,
          });
          return;
        }

        await processCommentaryJob(job.data.ballId, {
          providers,
          attemptNumber: job.attemptsMade + 1,
          maxRetries: env.AI_COMMENTARY_MAX_RETRIES,
        });
      },
      {
        connection: this.workerRedis,
        concurrency: env.AI_COMMENTARY_CONCURRENCY,
      },
    );

    this.worker.on('failed', (job, err) => {
      logger.warn(
        {
          jobId: job?.id,
          ballId: job?.data?.ballId,
          attemptsMade: job?.attemptsMade,
          err: err.message,
        },
        'Commentary BullMQ job failed attempt',
      );
    });

    this.sweepTimer = setInterval(() => {
      void this.sweepPendingOutbox();
    }, OUTBOX_SWEEP_INTERVAL_MS);
    this.sweepTimer.unref();

    this.started = true;
    aiMetrics.workerRunning = true;
    logger.info(
      { concurrency: env.AI_COMMENTARY_CONCURRENCY, maxRetries: env.AI_COMMENTARY_MAX_RETRIES },
      'AI commentary worker started',
    );
  }

  /**
   * Outbox recovery: re-enqueues any PENDING commentary rows left behind after
   * a server restart or transient Redis outage.
   */
  public async sweepPendingOutbox(): Promise<number> {
    if (createConfiguredAiProviders('commentary').length === 0) {
      return 0;
    }

    try {
      const cutoff = new Date(Date.now() - OUTBOX_STALE_MS);
      const pending = await prisma.commentary.findMany({
        where: {
          status: CommentaryStatus.PENDING,
          updatedAt: { lt: cutoff },
          retryCount: { lt: env.AI_COMMENTARY_MAX_RETRIES },
        },
        orderBy: { ballSeq: 'asc' },
        take: 25,
        select: {
          ballId: true,
          matchId: true,
          cycleId: true,
          ballSeq: true,
        },
      });

      let enqueued = 0;
      for (const row of pending) {
        const ok = await enqueueCommentaryJob(row);
        if (ok) enqueued += 1;
      }
      return enqueued;
    } catch (error) {
      logger.warn(
        { err: error instanceof Error ? error.message : 'Unknown error' },
        'Outbox sweep failed',
      );
      return 0;
    }
  }

  public async stop(): Promise<void> {
    this.started = false;
    aiMetrics.workerRunning = false;

    if (this.sweepTimer) {
      clearInterval(this.sweepTimer);
      this.sweepTimer = null;
    }

    if (this.worker) {
      try {
        await this.worker.close();
      } catch {
        // Ignore close errors during shutdown.
      }
      this.worker = null;
    }

    if (this.workerRedis) {
      try {
        await this.workerRedis.quit();
      } catch {
        this.workerRedis.disconnect();
      }
      this.workerRedis = null;
    }

    await closeCommentaryQueue();
  }
}

export const commentaryWorker = new CommentaryWorkerManager();
