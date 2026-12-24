import type { Redis } from 'ioredis';
import { logger } from '../../config/logger.js';
import { createManagedRedisClient, matchBallsChannel } from './redis.client.js';

export class RedisPublisher {
  private client: Redis | null = null;
  private publishedCount = 0;
  private publishFailures = 0;
  private connected = false;

  public async connect(): Promise<void> {
    if (!this.client) {
      this.client = createManagedRedisClient('publisher');
      this.client.on('ready', () => {
        this.connected = true;
      });
      this.client.on('close', () => {
        this.connected = false;
      });
      this.client.on('end', () => {
        this.connected = false;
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

  public async publishMatchBall(matchId: string, payloadJson: string): Promise<boolean> {
    if (!this.client || !this.isConnected()) {
      this.publishFailures += 1;
      return false;
    }

    try {
      const channel = matchBallsChannel(matchId);
      await this.client.publish(channel, payloadJson);
      this.publishedCount += 1;
      return true;
    } catch (error) {
      this.publishFailures += 1;
      logger.warn(
        { err: error instanceof Error ? error.message : 'Unknown error', matchId },
        'Redis publish failed for match ball event',
      );
      return false;
    }
  }

  public getStats(): { publishedCount: number; publishFailures: number; connected: boolean } {
    return {
      publishedCount: this.publishedCount,
      publishFailures: this.publishFailures,
      connected: this.isConnected(),
    };
  }

  public async close(): Promise<void> {
    const client = this.client;
    this.client = null;
    this.connected = false;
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

export const redisPublisher = new RedisPublisher();
