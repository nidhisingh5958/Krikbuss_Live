import crypto from 'node:crypto';
import type { BallCreatedEvent, BallHistoryItem } from '@krikbuzz/shared';
import { logger } from '../config/logger.js';
import { prisma } from '../infrastructure/prisma.js';
import { redisPublisher } from '../infrastructure/redis/redis.pub.js';
import { aiEventBus, type AiDomainEvent } from '../modules/ai/ai.events.js';
import { chatEventBus } from '../modules/chat/chat.events.js';
import type { ChatDomainEvent } from '../modules/chat/chat.types.js';
import { toBallHistoryItem } from '../modules/cricket/cricket.repository.js';
import { cricketEventBus } from '../modules/cricket/cricket.events.js';
import { predictionEventBus } from '../modules/predictions/predictions.events.js';
import type { PredictionDomainEvent } from '../modules/predictions/predictions.types.js';
import { wsMetrics } from './websocket.metrics.js';
import type { RedisMatchChannelPayload } from './websocket.types.js';

export type LocalFallbackBroadcast = (payload: RedisMatchChannelPayload) => void;

/**
 * Bridges internal domain event buses (`cricketEventBus` and `predictionEventBus`)
 * into the existing Redis Pub/Sub match channel.
 *
 * Single-path delivery rule:
 * - When Redis is connected, publishes to `krikbuzz:match:{matchId}:balls` so every
 *   API instance (including this one) fans out via Redis subscriber.
 * - When Redis is temporarily unavailable, falls back directly to local WS delivery.
 */
export class WebSocketEventPublisher {
  private unsubscribeBallBus: (() => void) | null = null;
  private unsubscribePredictionBus: (() => void) | null = null;
  private unsubscribeChatBus: (() => void) | null = null;
  private unsubscribeAiBus: (() => void) | null = null;
  private localFallback: LocalFallbackBroadcast | null = null;

  public start(localFallback: LocalFallbackBroadcast): void {
    this.stop();
    this.localFallback = localFallback;

    this.unsubscribeBallBus = cricketEventBus.onBallCreated(async (event) => {
      await this.handleBallCreated(event);
    });

    this.unsubscribePredictionBus = predictionEventBus.onEvent(async (event) => {
      await this.handlePredictionEvent(event);
    });

    this.unsubscribeChatBus = chatEventBus.onEvent(async (event) => {
      await this.handleChatEvent(event);
    });

    this.unsubscribeAiBus = aiEventBus.onEvent(async (event) => {
      await this.handleAiEvent(event);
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

  private async publishOrFallback(
    matchId: string,
    payload: RedisMatchChannelPayload,
  ): Promise<void> {
    const json = JSON.stringify(payload);
    const published = await redisPublisher.publishMatchBall(matchId, json);

    if (published) {
      wsMetrics.eventsPublished += 1;
      return;
    }

    wsMetrics.redisPublishFailures += 1;
    logger.warn(
      { matchId, eventType: payload.type },
      'Redis unavailable; falling back to local WebSocket broadcast',
    );
    this.localFallback?.(payload);
  }

  public async handleBallCreated(event: BallCreatedEvent): Promise<void> {
    const ballHistory = await this.resolveBallHistory(event);

    const payload: RedisMatchChannelPayload = {
      eventId: crypto.randomUUID(),
      type: 'ball',
      matchId: event.matchId,
      cycleId: event.cycleId,
      seq: event.seq,
      ball: ballHistory,
      scorecard: event.scorecard,
      publishedAt: new Date().toISOString(),
    };

    await this.publishOrFallback(event.matchId, payload);
  }

  public async handlePredictionEvent(event: PredictionDomainEvent): Promise<void> {
    const nowIso = new Date().toISOString();

    if (event.type === 'prediction.locked') {
      await this.publishOrFallback(event.matchId, {
        type: 'prediction.locked',
        eventId: crypto.randomUUID(),
        matchId: event.matchId,
        cycleId: event.cycleId,
        innings: event.innings,
        over: event.over,
        serverTime: nowIso,
      });
      return;
    }

    if (event.type === 'prediction.over_scored') {
      await this.publishOrFallback(event.matchId, {
        type: 'prediction.over_scored',
        eventId: crypto.randomUUID(),
        matchId: event.matchId,
        cycleId: event.cycleId,
        innings: event.innings,
        over: event.over,
        actualRuns: event.actualRuns,
        actualBucket: event.actualBucket,
        serverTime: nowIso,
      });
      return;
    }

    await this.publishOrFallback(event.matchId, {
      type: 'leaderboard.updated',
      eventId: crypto.randomUUID(),
      matchId: event.matchId,
      cycleId: event.cycleId,
      updatedAt: nowIso,
    });
  }

  public async handleChatEvent(event: ChatDomainEvent): Promise<void> {
    const nowIso = new Date().toISOString();

    if (event.type === 'chat.message') {
      await this.publishOrFallback(event.matchId, {
        type: 'chat.message',
        eventId: crypto.randomUUID(),
        matchId: event.matchId,
        cycleId: event.cycleId,
        message: event.message,
        serverTime: nowIso,
      });
      return;
    }

    await this.publishOrFallback(event.matchId, {
      type: 'chat.deleted',
      eventId: crypto.randomUUID(),
      matchId: event.matchId,
      cycleId: event.cycleId,
      messageId: event.messageId,
      serverTime: nowIso,
    });
  }

  public async handleAiEvent(event: AiDomainEvent): Promise<void> {
    if (event.type === 'commentary.generated') {
      await this.publishOrFallback(event.matchId, {
        type: 'commentary.generated',
        eventId: crypto.randomUUID(),
        matchId: event.matchId,
        cycleId: event.cycleId,
        ballId: event.ballId,
        ballSeq: event.ballSeq,
        commentary: {
          id: event.commentary.id,
          content: event.commentary.content,
          provider: event.commentary.provider,
          model: event.commentary.model,
          generatedAt: event.commentary.generatedAt,
        },
        serverTime: new Date().toISOString(),
      });
    }
  }

  public stop(): void {
    if (this.unsubscribeBallBus) {
      this.unsubscribeBallBus();
      this.unsubscribeBallBus = null;
    }
    if (this.unsubscribePredictionBus) {
      this.unsubscribePredictionBus();
      this.unsubscribePredictionBus = null;
    }
    if (this.unsubscribeChatBus) {
      this.unsubscribeChatBus();
      this.unsubscribeChatBus = null;
    }
    if (this.unsubscribeAiBus) {
      this.unsubscribeAiBus();
      this.unsubscribeAiBus = null;
    }
    this.localFallback = null;
  }
}

export const wsEventPublisher = new WebSocketEventPublisher();
