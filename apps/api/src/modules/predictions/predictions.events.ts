import { EventEmitter } from 'node:events';
import { logger } from '../../config/logger.js';
import type { PredictionDomainEvent } from './predictions.types.js';

export type PredictionEventListener = (event: PredictionDomainEvent) => void | Promise<void>;

class PredictionEventBus {
  private readonly emitter = new EventEmitter();

  constructor() {
    this.emitter.setMaxListeners(50);
  }

  public onEvent(listener: PredictionEventListener): () => void {
    const wrapped = (event: PredictionDomainEvent): void => {
      try {
        const result = listener(event);
        if (result && typeof (result as Promise<void>).catch === 'function') {
          (result as Promise<void>).catch((error: unknown) => {
            logger.error(
              {
                err: error instanceof Error ? error.message : error,
                eventType: event.type,
                matchId: event.matchId,
              },
              'Async prediction event listener failed',
            );
          });
        }
      } catch (error) {
        logger.error(
          {
            err: error instanceof Error ? error.message : error,
            eventType: event.type,
            matchId: event.matchId,
          },
          'Sync prediction event listener failed',
        );
      }
    };

    this.emitter.on('prediction.event', wrapped);
    return () => {
      this.emitter.off('prediction.event', wrapped);
    };
  }

  public emit(event: PredictionDomainEvent): void {
    this.emitter.emit('prediction.event', event);
  }

  public removeAllListeners(): void {
    this.emitter.removeAllListeners('prediction.event');
  }
}

export const predictionEventBus = new PredictionEventBus();
