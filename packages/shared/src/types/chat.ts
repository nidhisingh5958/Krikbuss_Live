export type ModerationStatus = 'PENDING' | 'APPROVED' | 'REJECTED' | 'DELETED';

export interface ChatMessageAuthor {
  id: string;
  name: string;
  avatarUrl: string | null;
  isVerified?: boolean;
}

/**
 * Public chat message shape returned by GET/POST /api/matches/:id/chat
 * and broadcast via WebSocket. Intentionally excludes moderation internals
 * and private user account fields.
 */
export interface ChatMessageDto {
  id: string;
  matchId: string;
  cycleId: string | null;
  text: string;
  user: ChatMessageAuthor;
  createdAt: string;
}

export interface SendChatMessageRequest {
  text: string;
}

export interface SendChatMessageResponse {
  success: true;
  message: ChatMessageDto;
}

export interface ChatHistoryResponse {
  matchId: string;
  messages: ChatMessageDto[];
  hasMore: boolean;
  oldestMessageId: string | null;
}

export interface DeleteChatMessageResponse {
  success: true;
  messageId: string;
}

export interface AdminModerationMessageDto {
  id: string;
  matchId: string;
  cycleId: string | null;
  text: string;
  moderationStatus: ModerationStatus;
  moderationCategory: string | null;
  moderationReason: string | null;
  moderationConfidence: number | null;
  moderationProvider: string | null;
  moderatedAt: string | null;
  deletedAt: string | null;
  createdAt: string;
  user: {
    id: string;
    name: string;
    avatarUrl: string | null;
  };
}

export interface AdminModerationListResponse {
  messages: AdminModerationMessageDto[];
  total: number;
}

export interface ChatMessage {
  id: string;
  userId: string;
  matchId: string;
  cycleId: string | null;
  text: string;
  moderationStatus: ModerationStatus;
  createdAt: string;
}
