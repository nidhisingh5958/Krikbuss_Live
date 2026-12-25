import { EventEmitter } from 'node:events';
import { logger } from '../../config/logger.js';

export interface CommentaryGeneratedDomainEvent {
  type: 'commentary.generated';
  matchId: string;
  cycleId: string | null;
  ballId: string;
  ballSeq: number;
  commentary: {
    id: string;
    content: string;
    provider: string | null;
    model: string | null;
    generatedAt: string;
  };
}

export type AiDomainEvent = CommentaryGeneratedDomainEvent;
export type AiEventListener = (event: AiDomainEvent) => void | Promise<void>;

class AiEventBus {
  private readonly emitter = new EventEmitter();

  constructor() {
    this.emitter.setMaxListeners(50);
  }

  public onEvent(listener: AiEventListener): () => void {
    const wrapped = (event: AiDomainEvent): void => {
      try {
        const result = listener(event);
        if (result && typeof (result as Promise<void>).catch === 'function') {
          (result as Promise<void>).catch((error: unknown) => {
            logger.error(
              {
                err: error instanceof Error ? error.message : 'Unknown error',
                eventType: event.type,
                matchId: event.matchId,
                ballId: event.ballId,
              },
              'Async AI event listener failed (persisted commentary unaffected)',
            );
          });
        }
      } catch (error) {
        logger.error(
          {
            err: error instanceof Error ? error.message : 'Unknown error',
            eventType: event.type,
            matchId: event.matchId,
            ballId: event.ballId,
          },
          'Sync AI event listener failed (persisted commentary unaffected)',
        );
      }
    };

    this.emitter.on('ai.event', wrapped);
    return () => {
      this.emitter.off('ai.event', wrapped);
    };
  }

  /**
   * Emitted strictly AFTER commentary is persisted in PostgreSQL.
   */
  public emit(event: AiDomainEvent): void {
    this.emitter.emit('ai.event', event);
  }

  public removeAllListeners(): void {
    this.emitter.removeAllListeners('ai.event');
  }
}

export const aiEventBus = new AiEventBus();
