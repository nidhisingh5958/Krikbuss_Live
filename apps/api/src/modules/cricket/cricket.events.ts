import { EventEmitter } from 'node:events';
import type { BallCreatedEvent } from '@krikbuzz/shared';
import { logger } from '../../config/logger.js';

export type BallCreatedListener = (event: BallCreatedEvent) => void | Promise<void>;

class CricketEventBus {
  private readonly emitter = new EventEmitter();

  constructor() {
    this.emitter.setMaxListeners(50);
  }

  public onBallCreated(listener: BallCreatedListener): () => void {
    const wrapped = (event: BallCreatedEvent): void => {
      try {
        const result = listener(event);
        if (result && typeof (result as Promise<void>).catch === 'function') {
          (result as Promise<void>).catch((error: unknown) => {
            logger.error(
              {
                err: error instanceof Error ? error.message : error,
                matchId: event.matchId,
                seq: event.seq,
              },
              'Async ball.created listener failed (persisted ball unaffected)',
            );
          });
        }
      } catch (error) {
        logger.error(
          {
            err: error instanceof Error ? error.message : error,
            matchId: event.matchId,
            seq: event.seq,
          },
          'Sync ball.created listener failed (persisted ball unaffected)',
        );
      }
    };

    this.emitter.on('ball.created', wrapped);
    return () => {
      this.emitter.off('ball.created', wrapped);
    };
  }

  /**
   * Emits a ball.created event ONLY after PostgreSQL has committed the delivery.
   * Listener errors are isolated and never roll back or lose the persisted ball.
   */
  public emitBallCreated(event: BallCreatedEvent): void {
    this.emitter.emit('ball.created', event);
  }

  public removeAllListeners(): void {
    this.emitter.removeAllListeners('ball.created');
  }
}

export const cricketEventBus = new CricketEventBus();
