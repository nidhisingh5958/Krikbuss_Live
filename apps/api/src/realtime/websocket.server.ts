import type { IncomingMessage, Server as HttpServer } from 'node:http';
import type { Duplex } from 'node:stream';
import type { InningsScorecard } from '@krikbuzz/shared';
import { WebSocket, WebSocketServer } from 'ws';
import { env } from '../config/env.js';
import { logger } from '../config/logger.js';
import { prisma } from '../infrastructure/prisma.js';
import { redisPublisher } from '../infrastructure/redis/redis.pub.js';
import { redisSubscriber } from '../infrastructure/redis/redis.sub.js';
import { authenticateWsUpgrade, extractClientIp, isOriginAllowed } from './websocket.auth.js';
import { MAX_CONSECUTIVE_SLOW_DROPS, WS_CLOSE_CODES, WS_PATH } from './websocket.constants.js';
import { WebSocketHeartbeat } from './websocket.heartbeat.js';
import { wsMetrics } from './websocket.metrics.js';
import {
  redisMatchEventSchema,
  wsClientInboundSchema,
  wsQueryParamsSchema,
} from './websocket.protocol.js';
import { wsEventPublisher } from './websocket.publisher.js';
import { WebSocketRegistry } from './websocket.registry.js';
import { runReplayAndTransitionToLive } from './websocket.replay.js';
import type {
  RedisBallBroadcastPayload,
  RedisMatchChannelPayload,
  WsBallMessage,
  WsConnectionRecord,
  WsErrorMessage,
  WsPongMessage,
} from './websocket.types.js';

export interface WebSocketGatewayOptions {
  heartbeatIntervalMs?: number;
  clientTimeoutMs?: number;
  maxPayloadBytes?: number;
  maxBufferedBytes?: number;
  maxConnectionsPerIp?: number;
  maxConnectionsPerUser?: number;
  enableRedis?: boolean;
}

export class WebSocketGateway {
  private readonly wss: WebSocketServer;
  private readonly registry = new WebSocketRegistry();
  private readonly heartbeat = new WebSocketHeartbeat();
  private readonly options: Required<WebSocketGatewayOptions>;
  private unsubscribeRedis: (() => void) | null = null;
  private httpServer: HttpServer | null = null;
  private upgradeListener: ((req: IncomingMessage, socket: Duplex, head: Buffer) => void) | null =
    null;
  private ready = false;

  constructor(options: WebSocketGatewayOptions = {}) {
    this.options = {
      heartbeatIntervalMs: options.heartbeatIntervalMs ?? env.WS_HEARTBEAT_INTERVAL_MS,
      clientTimeoutMs: options.clientTimeoutMs ?? env.WS_CLIENT_TIMEOUT_MS,
      maxPayloadBytes: options.maxPayloadBytes ?? env.WS_MAX_PAYLOAD_BYTES,
      maxBufferedBytes: options.maxBufferedBytes ?? env.WS_MAX_BUFFERED_BYTES,
      maxConnectionsPerIp: options.maxConnectionsPerIp ?? env.WS_MAX_CONNECTIONS_PER_IP,
      maxConnectionsPerUser: options.maxConnectionsPerUser ?? env.WS_MAX_CONNECTIONS_PER_USER,
      enableRedis: options.enableRedis ?? true,
    };

    this.wss = new WebSocketServer({
      noServer: true,
      maxPayload: this.options.maxPayloadBytes,
    });
  }

  public async attach(server: HttpServer): Promise<void> {
    this.httpServer = server;

    if (this.options.enableRedis) {
      await Promise.allSettled([redisPublisher.connect(), redisSubscriber.connect()]);
      this.unsubscribeRedis = redisSubscriber.onMessage((matchId, rawMessage) => {
        this.handleRedisMessage(matchId, rawMessage);
      });
    }

    wsEventPublisher.start((payload) => {
      this.broadcastEvent(payload);
    });

    this.heartbeat.start({
      registry: this.registry,
      intervalMs: this.options.heartbeatIntervalMs,
      timeoutMs: this.options.clientTimeoutMs,
    });

    this.upgradeListener = (req, socket, head) => {
      void this.handleUpgrade(req, socket, head);
    };

    server.on('upgrade', this.upgradeListener);
    this.ready = true;

    logger.info({ path: WS_PATH }, 'WebSocket gateway attached and ready');
  }

  private rejectUpgrade(socket: Duplex, statusCode: number, reason: string): void {
    if (!socket.destroyed) {
      socket.write(
        `HTTP/1.1 ${statusCode} ${reason}\r\nConnection: close\r\nContent-Type: text/plain\r\n\r\n${reason}`,
      );
      socket.destroy();
    }
  }

  private sendError(socket: WebSocket, code: string, message: string): void {
    if (socket.readyState === WebSocket.OPEN) {
      const errMsg: WsErrorMessage = { type: 'error', code, message };
      socket.send(JSON.stringify(errMsg));
    }
  }

  private sendJson = (conn: WsConnectionRecord, serialized: string): boolean => {
    if (conn.socket.readyState !== WebSocket.OPEN) {
      return false;
    }

    // Backpressure protection: skip sends for slow consumers and close persistently stalled sockets.
    if (conn.socket.bufferedAmount > this.options.maxBufferedBytes) {
      conn.consecutiveSlowDrops += 1;
      if (conn.consecutiveSlowDrops >= MAX_CONSECUTIVE_SLOW_DROPS) {
        wsMetrics.slowClientDisconnects += 1;
        logger.warn(
          {
            connectionId: conn.id,
            matchId: conn.matchId,
            bufferedAmount: conn.socket.bufferedAmount,
          },
          'Closing persistently slow WebSocket consumer',
        );
        conn.socket.close(
          WS_CLOSE_CODES.SLOW_CONSUMER,
          'Slow consumer backpressure limit exceeded',
        );
      }
      return false;
    }

    conn.consecutiveSlowDrops = 0;
    try {
      conn.socket.send(serialized);
      return true;
    } catch {
      return false;
    }
  };

  private async handleUpgrade(req: IncomingMessage, socket: Duplex, head: Buffer): Promise<void> {
    wsMetrics.connectionAttempts += 1;

    let url: URL;
    try {
      url = new URL(req.url ?? '/', 'http://localhost');
    } catch {
      this.rejectUpgrade(socket, 400, 'Bad Request');
      return;
    }

    if (url.pathname !== WS_PATH) {
      this.rejectUpgrade(socket, 404, 'Not Found');
      return;
    }

    if (!isOriginAllowed(req)) {
      this.rejectUpgrade(socket, 403, 'Origin Forbidden');
      return;
    }

    const queryResult = wsQueryParamsSchema.safeParse({
      matchId: url.searchParams.get('matchId') ?? '',
      since: url.searchParams.get('since') ?? undefined,
      ticket: url.searchParams.get('ticket') ?? undefined,
    });

    if (!queryResult.success) {
      this.wss.handleUpgrade(req, socket, head, (ws) => {
        this.sendError(
          ws,
          'INVALID_QUERY',
          queryResult.error.issues[0]?.message ?? 'Invalid query',
        );
        ws.close(WS_CLOSE_CODES.INVALID_MATCH, 'Invalid query parameters');
      });
      return;
    }

    const { matchId, since, ticket } = queryResult.data;

    // Validate authentication (anonymous public watch allowed; supplied creds must be valid!).
    const auth = await authenticateWsUpgrade(req, ticket);
    if (!auth.allowed) {
      this.wss.handleUpgrade(req, socket, head, (ws) => {
        this.sendError(ws, 'UNAUTHORIZED', auth.reason ?? 'Authentication failed');
        ws.close(WS_CLOSE_CODES.UNAUTHORIZED, 'Unauthorized');
      });
      return;
    }

    // Validate requested match exists before accepting subscription.
    const matchExists = await prisma.match.findUnique({
      where: { id: matchId },
      select: { id: true },
    });

    if (!matchExists) {
      this.wss.handleUpgrade(req, socket, head, (ws) => {
        this.sendError(ws, 'INVALID_MATCH', 'The requested match does not exist.');
        ws.close(WS_CLOSE_CODES.INVALID_MATCH, 'Invalid match');
      });
      return;
    }

    const ip = extractClientIp(req);
    const limitCheck = this.registry.canAccept({
      ip,
      userId: auth.userId,
      maxPerIp: this.options.maxConnectionsPerIp,
      maxPerUser: this.options.maxConnectionsPerUser,
    });

    if (!limitCheck.allowed) {
      this.wss.handleUpgrade(req, socket, head, (ws) => {
        this.sendError(ws, 'CONNECTION_LIMIT', limitCheck.reason ?? 'Connection limit reached');
        ws.close(WS_CLOSE_CODES.CONNECTION_LIMIT, 'Connection limit exceeded');
      });
      return;
    }

    this.wss.handleUpgrade(req, socket, head, (ws) => {
      void this.onConnection(ws, {
        matchId,
        since,
        userId: auth.userId,
        role: auth.role,
        ip,
      });
    });
  }

  private async onConnection(
    ws: WebSocket,
    meta: {
      matchId: string;
      since: number | undefined;
      userId: string | null;
      role: WsConnectionRecord['role'];
      ip: string;
    },
  ): Promise<void> {
    // Register in 'replaying' mode AND subscribe to Redis BEFORE reading high-water seq
    // so zero live balls can slip between DB snapshot and live fanout.
    const conn = this.registry.register({
      socket: ws,
      matchId: meta.matchId,
      userId: meta.userId,
      role: meta.role,
      ip: meta.ip,
      initialSince: meta.since,
    });

    if (this.options.enableRedis) {
      await redisSubscriber.acquireMatchChannel(conn.matchId);
    }

    ws.on('pong', () => {
      conn.lastHeartbeatAt = Date.now();
    });

    ws.on('message', (rawData) => {
      conn.lastHeartbeatAt = Date.now();
      let parsedJson: unknown;
      try {
        parsedJson = JSON.parse(rawData.toString('utf8'));
      } catch {
        this.sendError(ws, 'INVALID_JSON', 'Messages must be valid JSON.');
        return;
      }

      const validated = wsClientInboundSchema.safeParse(parsedJson);
      if (!validated.success) {
        this.sendError(
          ws,
          'READ_ONLY_CONNECTION',
          'WebSocket connections are read-only; only ping messages are accepted.',
        );
        return;
      }

      const pong: WsPongMessage = { type: 'pong', serverTime: new Date().toISOString() };
      this.sendJson(conn, JSON.stringify(pong));
    });

    const cleanup = () => {
      const removed = this.registry.unregister(conn.id);
      if (removed && this.options.enableRedis) {
        void redisSubscriber.releaseMatchChannel(removed.matchId);
      }
    };

    ws.on('close', cleanup);
    ws.on('error', () => {
      cleanup();
    });

    try {
      await runReplayAndTransitionToLive({
        conn,
        since: meta.since,
        sendJson: this.sendJson,
      });
    } catch (error) {
      logger.error(
        { err: error instanceof Error ? error.message : error, matchId: conn.matchId },
        'Replay failed during WebSocket connection setup',
      );
      this.sendError(ws, 'REPLAY_FAILED', 'Unable to synchronize match history.');
      ws.close(WS_CLOSE_CODES.INTERNAL_ERROR, 'Replay failed');
      cleanup();
    }
  }

  public handleRedisMessage(matchId: string, rawMessage: string): void {
    let parsed: unknown;
    try {
      parsed = JSON.parse(rawMessage);
    } catch {
      wsMetrics.invalidRedisPayloads += 1;
      logger.warn({ matchId }, 'Ignored malformed JSON received from Redis channel');
      return;
    }

    const result = redisMatchEventSchema.safeParse(parsed);
    if (!result.success) {
      wsMetrics.invalidRedisPayloads += 1;
      logger.warn({ matchId }, 'Ignored invalid event schema from Redis channel');
      return;
    }

    if (result.data.type === 'ball') {
      this.broadcastBall({
        ...result.data,
        scorecard: result.data.scorecard as InningsScorecard | null,
      });
      return;
    }

    this.broadcastEvent(result.data);
  }

  public broadcastEvent(payload: RedisMatchChannelPayload): void {
    if (payload.type === 'ball') {
      this.broadcastBall(payload);
      return;
    }

    const connections = this.registry.getRoomConnections(payload.matchId);
    if (connections.length === 0) {
      return;
    }

    // Prediction events do not share ball sequence numbers and are delivered independently.
    const serialized = JSON.stringify(payload);
    for (const conn of connections) {
      if (conn.mode === 'closing') {
        continue;
      }
      if (this.sendJson(conn, serialized)) {
        wsMetrics.eventsDelivered += 1;
      }
    }
  }

  public broadcastBall(payload: RedisBallBroadcastPayload): void {
    const connections = this.registry.getRoomConnections(payload.matchId);
    if (connections.length === 0) {
      return;
    }

    const ballMsg: WsBallMessage = {
      type: 'ball',
      eventId: payload.eventId,
      matchId: payload.matchId,
      cycleId: payload.cycleId,
      seq: payload.seq,
      ball: payload.ball,
      scorecard: payload.scorecard,
      serverTime: new Date().toISOString(),
    };

    // Pre-serialize once per match per API instance for efficient fanout.
    const serialized = JSON.stringify(ballMsg);
    const createdMs = Date.parse(payload.ball.createdAt);
    const nowMs = Date.now();

    for (const conn of connections) {
      if (conn.mode === 'closing') {
        continue;
      }

      if (conn.mode === 'replaying') {
        // Buffer live events until replay finishes so ordering is strictly preserved.
        if (!conn.replayBuffer.has(payload.seq)) {
          conn.replayBuffer.set(payload.seq, ballMsg);
        }
        continue;
      }

      if (payload.seq <= conn.lastSentSeq) {
        wsMetrics.duplicatesSuppressed += 1;
        continue;
      }

      if (this.sendJson(conn, serialized)) {
        conn.lastSentSeq = payload.seq;
        wsMetrics.eventsDelivered += 1;
        if (Number.isFinite(createdMs)) {
          wsMetrics.recordDeliveryLatency(Math.max(0, nowMs - createdMs));
        }
      }
    }
  }

  public isReady(): boolean {
    return this.ready;
  }

  public getRegistry(): WebSocketRegistry {
    return this.registry;
  }

  public getStatus() {
    return {
      ready: this.ready,
      redisConnected:
        !this.options.enableRedis ||
        (redisPublisher.isConnected() && redisSubscriber.isConnected()),
      rooms: this.registry.getRoomCounts(),
      metrics: wsMetrics.snapshot(),
    };
  }

  public async close(): Promise<void> {
    this.ready = false;
    wsEventPublisher.stop();
    this.heartbeat.stop();

    if (this.unsubscribeRedis) {
      this.unsubscribeRedis();
      this.unsubscribeRedis = null;
    }

    if (this.httpServer && this.upgradeListener) {
      this.httpServer.off('upgrade', this.upgradeListener);
      this.upgradeListener = null;
      this.httpServer = null;
    }

    for (const conn of this.registry.getAllConnections()) {
      try {
        conn.socket.close(WS_CLOSE_CODES.NORMAL, 'Server shutting down');
      } catch {
        conn.socket.terminate();
      }
    }
    this.registry.clear();

    await new Promise<void>((resolve) => {
      this.wss.close(() => resolve());
    });

    if (this.options.enableRedis) {
      await Promise.allSettled([redisSubscriber.close(), redisPublisher.close()]);
    }

    logger.info('WebSocket gateway closed cleanly');
  }
}

export const webSocketGateway = new WebSocketGateway();
