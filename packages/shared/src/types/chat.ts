export type ModerationStatus = 'PENDING' | 'APPROVED' | 'REJECTED';

export interface ChatMessage {
  id: string;
  userId: string;
  matchId: string;
  text: string;
  moderationStatus: ModerationStatus;
  createdAt: string;
}
