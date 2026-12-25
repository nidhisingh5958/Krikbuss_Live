import type {
  BallHistoryItem,
  InningsScorecard,
  UserRole,
  WsBallMessage,
  WsChatDeletedEvent,
  WsChatMessageEvent,
  WsCommentaryGeneratedEvent,
  WsConnectedMessage,
  WsErrorMessage,
  WsLeaderboardUpdatedMessage,
  WsPongMessage,
  WsPredictionLockedMessage,
  WsPredictionOverScoredMessage,
  WsReplayCompleteMessage,
  WsServerMessage,
} from '@krikbuzz/shared';
import type { WebSocket } from 'ws';

export type ConnectionMode = 'replaying' | 'live' | 'closing';

export interface WsConnectionRecord {
  id: string;
  socket: WebSocket;
  matchId: string;
  userId: string | null;
  role: UserRole | null;
  ip: string;
  connectedAt: number;
  lastHeartbeatAt: number;
  lastSentSeq: number;
  mode: ConnectionMode;
  consecutiveSlowDrops: number;
  replayBuffer: Map<number, WsBallMessage>;
}

export interface RedisBallBroadcastPayload {
  eventId: string;
  type: 'ball';
  matchId: string;
  cycleId: string;
  seq: number;
  ball: BallHistoryItem;
  scorecard: InningsScorecard | null;
  publishedAt: string;
}

export type RedisMatchChannelPayload =
  | RedisBallBroadcastPayload
  | WsPredictionLockedMessage
  | WsPredictionOverScoredMessage
  | WsLeaderboardUpdatedMessage
  | WsChatMessageEvent
  | WsChatDeletedEvent
  | WsCommentaryGeneratedEvent;

export type {
  WsBallMessage,
  WsChatDeletedEvent,
  WsChatMessageEvent,
  WsCommentaryGeneratedEvent,
  WsConnectedMessage,
  WsErrorMessage,
  WsLeaderboardUpdatedMessage,
  WsPongMessage,
  WsPredictionLockedMessage,
  WsPredictionOverScoredMessage,
  WsReplayCompleteMessage,
  WsServerMessage,
};
