import type { ChatMessageDto } from '@krikbuzz/shared';

export interface ChatMessageCreatedEvent {
  type: 'chat.message';
  matchId: string;
  cycleId: string | null;
  message: ChatMessageDto;
}

export interface ChatMessageDeletedEvent {
  type: 'chat.deleted';
  matchId: string;
  cycleId: string | null;
  messageId: string;
}

export type ChatDomainEvent = ChatMessageCreatedEvent | ChatMessageDeletedEvent;
