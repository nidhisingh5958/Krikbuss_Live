import type { ChatMessageDto } from './chat.js';
import type { BallHistoryItem, InningsScorecard } from './match.js';
import type { PredictionBucketLabel } from './prediction.js';

/**
 * Strongly typed WebSocket protocol messages for Part 4 real-time match feeds.
 */
export interface WsConnectedMessage {
  type: 'connected';
  matchId: string;
  lastSeq: number;
  serverTime: string;
}

export interface WsReplayCompleteMessage {
  type: 'replay.complete';
  matchId: string;
  fromSeq: number;
  toSeq: number;
  count: number;
  serverTime: string;
}

export interface WsBallMessage {
  type: 'ball';
  eventId: string;
  matchId: string;
  cycleId: string;
  seq: number;
  ball: BallHistoryItem;
  scorecard: InningsScorecard | null;
  replayed?: boolean;
  serverTime: string;
}

export interface WsPongMessage {
  type: 'pong';
  serverTime: string;
}

export interface WsErrorMessage {
  type: 'error';
  code: string;
  message: string;
}

export interface WsPredictionLockedMessage {
  type: 'prediction.locked';
  eventId: string;
  matchId: string;
  cycleId: string;
  innings: number;
  over: number;
  serverTime: string;
}

export interface WsPredictionOverScoredMessage {
  type: 'prediction.over_scored';
  eventId: string;
  matchId: string;
  cycleId: string;
  innings: number;
  over: number;
  actualRuns: number;
  actualBucket: PredictionBucketLabel;
  serverTime: string;
}

export interface WsLeaderboardUpdatedMessage {
  type: 'leaderboard.updated';
  eventId: string;
  matchId: string;
  cycleId: string;
  updatedAt: string;
}

export interface WsChatMessageEvent {
  type: 'chat.message';
  eventId: string;
  matchId: string;
  cycleId: string | null;
  message: ChatMessageDto;
  serverTime: string;
}

export interface WsChatDeletedEvent {
  type: 'chat.deleted';
  eventId: string;
  matchId: string;
  cycleId: string | null;
  messageId: string;
  serverTime: string;
}

export interface WsCommentaryGeneratedEvent {
  type: 'commentary.generated';
  eventId: string;
  matchId: string;
  cycleId: string | null;
  ballId: string;
  ballSeq: number;
  commentary: {
    id: string;
    content: string;
    provider?: string | null;
    model?: string | null;
    generatedAt?: string | null;
  };
  serverTime: string;
}

export type WsServerMessage =
  | WsConnectedMessage
  | WsReplayCompleteMessage
  | WsBallMessage
  | WsPredictionLockedMessage
  | WsPredictionOverScoredMessage
  | WsLeaderboardUpdatedMessage
  | WsChatMessageEvent
  | WsChatDeletedEvent
  | WsCommentaryGeneratedEvent
  | WsPongMessage
  | WsErrorMessage;

export type WsClientInboundMessage = { type: 'ping' };

export interface WsTicketResponse {
  ticket: string;
  expiresInSeconds: number;
}

export interface ReadinessResponse {
  status: 'ok' | 'degraded';
  realtime: {
    websocket: 'ready' | 'stopped';
    redis: 'connected' | 'disconnected';
  };
  metrics?: {
    activeConnections: number;
    eventsPublished: number;
    eventsDelivered: number;
    replaysCompleted: number;
    slowClientDisconnects: number;
  };
  ai?: {
    commentaryGenerated: number;
    commentaryFailed: number;
    commentaryRetries: number;
    askRequests: number;
    askErrors: number;
    workerRunning: boolean;
  };
  simulator?: {
    matchId: string;
    running: boolean;
    hasLock: boolean;
    ballsGenerated: number;
    generationFailures: number;
    lastBallAt: string | null;
  };
}

/**
 * Generic versioned event envelope retained for future Part 5–7 event families
 * (predictions, chat, AI commentary).
 */
export interface WebSocketEventEnvelope<TType extends string = string, TPayload = unknown> {
  eventId: string;
  type: TType;
  version: 1;
  matchId: string | null;
  sequence: number;
  timestamp: string;
  source: 'api' | 'simulator' | 'ai-worker' | 'system';
  payload: TPayload;
}
