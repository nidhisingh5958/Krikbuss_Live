import type { ChatMessage } from './chat.js';
import type { Ball, Innings, MatchStatus } from './match.js';
import type { PredictionStatus } from './prediction.js';

/**
 * Envelope shared by every real-time event sent over WebSocket.
 * `sequence` is monotonically increasing per matchId (0 for global/system events)
 * to support gap detection and replay on client reconnection.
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

export interface ConnectionAckPayload {
  connectionId: string;
  serverTime: string;
  heartbeatIntervalMs: number;
}

export interface MatchStatusChangedPayload {
  matchId: string;
  previousStatus: MatchStatus;
  status: MatchStatus;
  resultSummary: string | null;
}

export interface BallRecordedPayload {
  ball: Ball;
  innings: Pick<
    Innings,
    'id' | 'inningsNumber' | 'runs' | 'wickets' | 'oversDisplay' | 'runRate' | 'requiredRunRate'
  >;
}

export interface ChatMessageCreatedPayload {
  message: ChatMessage;
}

export interface PredictionResolvedPayload {
  predictionId: string;
  matchId: string;
  status: PredictionStatus;
  awardedPoints: number | null;
}

export interface AiCommentaryGeneratedPayload {
  matchId: string;
  ballSequence: number;
  headline: string;
  narrative: string;
  provider: string;
  model: string;
  isAdvisoryOnly: true;
}

export interface ReplayCompletePayload {
  matchId: string;
  fromSequence: number;
  toSequence: number;
  replayedCount: number;
}

export interface ServerErrorPayload {
  code: string;
  message: string;
}

export interface WebSocketEventMap {
  'system.connected': ConnectionAckPayload;
  'system.pong': { serverTime: string };
  'system.error': ServerErrorPayload;
  'match.status_changed': MatchStatusChangedPayload;
  'match.ball_recorded': BallRecordedPayload;
  'match.replay_complete': ReplayCompletePayload;
  'chat.message_created': ChatMessageCreatedPayload;
  'prediction.resolved': PredictionResolvedPayload;
  'ai.commentary_generated': AiCommentaryGeneratedPayload;
}

export type WebSocketEventType = keyof WebSocketEventMap;

export type WebSocketEvent<TType extends WebSocketEventType = WebSocketEventType> =
  TType extends WebSocketEventType
    ? WebSocketEventEnvelope<TType, WebSocketEventMap[TType]>
    : never;

export type WsClientMessage =
  | { type: 'ping' }
  | { type: 'match.subscribe'; matchId: string; lastSequence?: number }
  | { type: 'match.unsubscribe'; matchId: string };
