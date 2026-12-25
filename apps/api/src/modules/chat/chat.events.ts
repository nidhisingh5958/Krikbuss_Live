import { EventEmitter } from 'node:events';
import { logger } from '../../config/logger.js';
import type { ChatDomainEvent } from './chat.types.js';

export type ChatEventListener = (event: ChatDomainEvent) => void | Promise<void>;

class ChatEventBus {
  private readonly emitter = new EventEmitter();

  constructor() {
    this.emitter.setMaxListeners(50);
  }

  public onEvent(listener: ChatEventListener): () => void {
    const wrapped = (event: ChatDomainEvent): void => {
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
              'Async chat event listener failed',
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
          'Sync chat event listener failed',
        );
      }
    };

    this.emitter.on('chat.event', wrapped);
    return () => {
      this.emitter.off('chat.event', wrapped);
    };
  }

  public emit(event: ChatDomainEvent): void {
    this.emitter.emit('chat.event', event);
  }

  public removeAllListeners(): void {
    this.emitter.removeAllListeners('chat.event');
  }
}

export const chatEventBus = new ChatEventBus();
