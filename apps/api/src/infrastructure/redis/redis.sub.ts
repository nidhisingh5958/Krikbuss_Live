import type { Redis } from 'ioredis';
import { logger } from '../../config/logger.js';
import {
  createManagedRedisClient,
  extractMatchIdFromChannel,
  matchBallsChannel,
} from './redis.client.js';

export type MatchChannelMessageHandler = (matchId: string, rawMessage: string) => void;

/**
 * Reference-counted Redis Pub/Sub subscriber.
 * Subscribes to `krikbuzz:match:{matchId}:balls` only while at least one local
 * consumer watches that match, and automatically re-subscribes on reconnect.
 */
export class RedisSubscriber {
  private client: Redis | null = null;
  private connected = false;
  private subscriberFailures = 0;
  private messagesReceived = 0;
  private readonly channelRefCounts = new Map<string, number>();
  private readonly handlers = new Set<MatchChannelMessageHandler>();

  public onMessage(handler: MatchChannelMessageHandler): () => void {
    this.handlers.add(handler);
    return () => {
      this.handlers.delete(handler);
    };
  }

  public async connect(): Promise<void> {
    if (!this.client) {
      this.client = createManagedRedisClient('subscriber');

      this.client.on('ready', () => {
        this.connected = true;
        void this.resubscribeAll();
      });

      this.client.on('close', () => {
        this.connected = false;
      });

      this.client.on('end', () => {
        this.connected = false;
      });

      this.client.on('message', (channel: string, message: string) => {
        this.messagesReceived += 1;
        const matchId = extractMatchIdFromChannel(channel);
        if (!matchId) {
          return;
        }
        for (const handler of this.handlers) {
          try {
            handler(matchId, message);
          } catch (error) {
            this.subscriberFailures += 1;
            logger.error(
              { err: error instanceof Error ? error.message : 'Unknown error', matchId },
              'Redis subscriber message handler failed',
            );
          }
        }
      });
    }

    if (this.client.status === 'wait') {
      await this.client.connect();
    }
    this.connected = this.client.status === 'ready';
  }

  public isConnected(): boolean {
    return this.connected && this.client?.status === 'ready';
  }

  private async resubscribeAll(): Promise<void> {
    if (!this.client || !this.isConnected()) {
      return;
    }
    const channels = [...this.channelRefCounts.keys()].map(matchBallsChannel);
    if (channels.length === 0) {
      return;
    }
    try {
      await this.client.subscribe(...channels);
      logger.info({ channelCount: channels.length }, 'Resubscribed to active match channels');
    } catch (error) {
      this.subscriberFailures += 1;
      logger.warn(
        { err: error instanceof Error ? error.message : 'Unknown error' },
        'Failed to resubscribe Redis channels after reconnect',
      );
    }
  }

  public async acquireMatchChannel(matchId: string): Promise<void> {
    const nextCount = (this.channelRefCounts.get(matchId) ?? 0) + 1;
    this.channelRefCounts.set(matchId, nextCount);

    if (nextCount > 1 || !this.client || !this.isConnected()) {
      return;
    }

    try {
      await this.client.subscribe(matchBallsChannel(matchId));
    } catch (error) {
      this.subscriberFailures += 1;
      logger.warn(
        { err: error instanceof Error ? error.message : 'Unknown error', matchId },
        'Failed to subscribe to Redis match channel',
      );
    }
  }

  public async releaseMatchChannel(matchId: string): Promise<void> {
    const current = this.channelRefCounts.get(matchId) ?? 0;
    if (current <= 1) {
      this.channelRefCounts.delete(matchId);
      if (this.client && this.isConnected()) {
        try {
          await this.client.unsubscribe(matchBallsChannel(matchId));
        } catch (error) {
          this.subscriberFailures += 1;
          logger.warn(
            { err: error instanceof Error ? error.message : 'Unknown error', matchId },
            'Failed to unsubscribe from Redis match channel',
          );
        }
      }
      return;
    }
    this.channelRefCounts.set(matchId, current - 1);
  }

  public getStats(): {
    connected: boolean;
    subscribedChannels: number;
    messagesReceived: number;
    subscriberFailures: number;
  } {
    return {
      connected: this.isConnected(),
      subscribedChannels: this.channelRefCounts.size,
      messagesReceived: this.messagesReceived,
      subscriberFailures: this.subscriberFailures,
    };
  }

  public async close(): Promise<void> {
    const client = this.client;
    this.client = null;
    this.connected = false;
    this.channelRefCounts.clear();
    this.handlers.clear();
    if (!client) {
      return;
    }
    try {
      if (client.status === 'ready' || client.status === 'connect') {
        await client.quit();
      } else {
        client.disconnect();
      }
    } catch {
      client.disconnect();
    }
  }
}

export const redisSubscriber = new RedisSubscriber();
