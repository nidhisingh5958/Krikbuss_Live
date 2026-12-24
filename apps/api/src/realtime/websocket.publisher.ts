import crypto from 'node:crypto';
import type { BallCreatedEvent, BallHistoryItem } from '@krikbuzz/shared';
import { logger } from '../config/logger.js';
import { prisma } from '../infrastructure/prisma.js';
import { redisPublisher } from '../infrastructure/redis/redis.pub.js';
import { toBallHistoryItem } from '../modules/cricket/cricket.repository.js';
import { cricketEventBus } from '../modules/cricket/cricket.events.js';
import { wsMetrics } from './websocket.metrics.js';
import type { RedisBallBroadcastPayload } from './websocket.types.js';

export type LocalFallbackBroadcast = (payload: RedisBallBroadcastPayload) => void;

/**
 * Bridges Part 3's internal `cricketEventBus` (`ball.created`) into Redis Pub/Sub.
 *
 * Single-path delivery rule (no duplicate local + Redis emission):
 * - When Redis publisher is connected, publishes to `krikbuzz:match:{matchId}:balls`
 *   and every API instance (including this one) fans out via Redis subscriber.
 * - When Redis is temporarily unavailable, falls back directly to local WS delivery
 *   so fans connected to this instance continue receiving live balls immediately.
 */
export class WebSocketEventPublisher {
  private unsubscribeBus: (() => void) | null = null;
  private localFallback: LocalFallbackBroadcast | null = null;

  public start(localFallback: LocalFallbackBroadcast): void {
    this.stop();
    this.localFallback = localFallback;

    this.unsubscribeBus = cricketEventBus.onBallCreated(async (event) => {
      await this.handleBallCreated(event);
    });
  }

  private async resolveBallHistory(event: BallCreatedEvent): Promise<BallHistoryItem> {
    if (event.ballHistory) {
      return event.ballHistory;
    }

    const row = await prisma.ball.findUnique({
      where: { id: event.ball.id },
      include: {
        innings: { select: { inningsNumber: true } },
        batter: { select: { id: true, name: true } },
        nonStriker: { select: { id: true, name: true } },
        bowler: { select: { id: true, name: true } },
        dismissedPlayer: { select: { id: true, name: true } },
        fielder: { select: { id: true, name: true } },
      },
    });

    if (!row) {
      throw new Error(`Persisted ball ${event.ball.id} not found for WS broadcast`);
    }

    return toBallHistoryItem(row);
  }

  public async handleBallCreated(event: BallCreatedEvent): Promise<void> {
    const ballHistory = await this.resolveBallHistory(event);

    const payload: RedisBallBroadcastPayload = {
      eventId: crypto.randomUUID(),
      type: 'ball',
      matchId: event.matchId,
      cycleId: event.cycleId,
      seq: event.seq,
      ball: ballHistory,
      scorecard: event.scorecard,
      publishedAt: new Date().toISOString(),
    };

    const json = JSON.stringify(payload);
    const published = await redisPublisher.publishMatchBall(event.matchId, json);

    if (published) {
      wsMetrics.eventsPublished += 1;
      return;
    }

    // Redis outage fallback: keep healthy local clients up-to-date.
    wsMetrics.redisPublishFailures += 1;
    logger.warn(
      { matchId: event.matchId, seq: event.seq },
      'Redis unavailable; falling back to local WebSocket broadcast',
    );
    this.localFallback?.(payload);
  }

  public stop(): void {
    if (this.unsubscribeBus) {
      this.unsubscribeBus();
      this.unsubscribeBus = null;
    }
    this.localFallback = null;
  }
}

export const wsEventPublisher = new WebSocketEventPublisher();
