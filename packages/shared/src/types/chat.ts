export type ChatMessageStatus = 'VISIBLE' | 'FLAGGED' | 'REMOVED';

export interface ChatMessage {
  id: string;
  matchId: string;
  userId: string;
  username: string;
  displayName: string;
  avatarUrl: string | null;
  content: string;
  status: ChatMessageStatus;
  replyToMessageId: string | null;
  createdAt: string;
  editedAt: string | null;
}
