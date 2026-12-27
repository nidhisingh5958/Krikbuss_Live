import { WebSocket } from 'ws';
import { prisma } from '../infrastructure/prisma.js';
import { toBallHistoryItem } from '../modules/cricket/cricket.repository.js';
import { REPLAY_PAGE_SIZE } from './websocket.constants.js';
import { wsMetrics } from './websocket.metrics.js';
import type {
  WsBallMessage,
  WsConnectedMessage,
  WsConnectionRecord,
  WsReplayCompleteMessage,
} from './websocket.types.js';

export type SendJsonFn = (conn: WsConnectionRecord, payload: string) => boolean;

function isConnectionClosed(conn: WsConnectionRecord): boolean {
  return conn.mode === 'closing' || conn.socket.readyState !== WebSocket.OPEN;
}

/**
 * Queries persisted balls in (since, upToSeq] ordered strictly ascending by seq.
 */
async function fetchBallsRange(
  matchId: string,
  since: number,
  upToSeq: number,
): Promise<WsBallMessage[]> {
  const results: WsBallMessage[] = [];
  let cursor = since;

  while (cursor < upToSeq) {
    const rows = await prisma.ball.findMany({
      where: {
        matchId,
        seq: { gt: cursor, lte: upToSeq },
      },
      include: {
        innings: { select: { inningsNumber: true } },
        batter: { select: { id: true, name: true } },
        nonStriker: { select: { id: true, name: true } },
        bowler: { select: { id: true, name: true } },
        dismissedPlayer: { select: { id: true, name: true } },
        fielder: { select: { id: true, name: true } },
      },
      orderBy: { seq: 'asc' },
      take: REPLAY_PAGE_SIZE,
    });

    if (rows.length === 0) {
      break;
    }

    const nowIso = new Date().toISOString();
    for (const row of rows) {
      const history = toBallHistoryItem(row);
      results.push({
        type: 'ball',
        eventId: `replay-${row.matchId}-${row.seq}`,
        matchId: row.matchId,
        cycleId: row.cycleId ?? '',
        seq: row.seq,
        ball: history,
        scorecard: null,
        replayed: true,
        serverTime: nowIso,
      });
      cursor = row.seq;
    }
  }

  return results;
}

/**
 * Race-condition-proof replay algorithm:
 *
 * Precondition: `conn` is already registered in `mode = 'replaying'` AND the
 * Redis channel subscription is active, so any live balls arriving concurrently
 * are buffered inside `conn.replayBuffer` rather than sent out of order.
 */
export async function runReplayAndTransitionToLive(params: {
  conn: WsConnectionRecord;
  since: number | undefined;
  sendJson: SendJsonFn;
}): Promise<void> {
  const { conn, since, sendJson } = params;
  const startedAt = Date.now();
  let replayedCount = 0;

  // Step 1: capture consistent high-water sequence from DB (authoritative source of truth).
  const match = await prisma.match.findUnique({
    where: { id: conn.matchId },
    select: { lastBallSeq: true },
  });

  if (!match || isConnectionClosed(conn)) {
    return;
  }

  const highWaterSeq = match.lastBallSeq;
  const fromSeq = since !== undefined ? since : highWaterSeq;
  conn.lastSentSeq = fromSeq;

  // Step 2: send connection ack immediately with authoritative highWaterSeq.
  const connectedMsg: WsConnectedMessage = {
    type: 'connected',
    matchId: conn.matchId,
    lastSeq: highWaterSeq,
    serverTime: new Date().toISOString(),
  };
  sendJson(conn, JSON.stringify(connectedMsg));

  // Step 3: replay persisted backlog when client requested `since < highWaterSeq`.
  if (since !== undefined && since < highWaterSeq) {
    const replayBalls = await fetchBallsRange(conn.matchId, since, highWaterSeq);
    for (const msg of replayBalls) {
      if (isConnectionClosed(conn)) {
        return;
      }
      if (msg.seq <= conn.lastSentSeq) {
        wsMetrics.duplicatesSuppressed += 1;
        continue;
      }
      if (sendJson(conn, JSON.stringify(msg))) {
        conn.lastSentSeq = msg.seq;
        replayedCount += 1;
        wsMetrics.eventsDelivered += 1;
      } else {
        // Do NOT falsely transition to live or emit replay.complete when backpressure aborted replay.
        return;
      }
    }
  }

  // Step 4 & 5: flush any live events buffered during replay in strict ascending order.
  let safetyIterations = 0;
  while (safetyIterations < 20) {
    safetyIterations += 1;
    if (isConnectionClosed(conn)) {
      return;
    }

    if (conn.replayBuffer.size === 0) {
      break;
    }

    const buffered = [...conn.replayBuffer.values()].sort((a, b) => a.seq - b.seq);
    conn.replayBuffer.clear();

    for (const msg of buffered) {
      if (isConnectionClosed(conn)) {
        return;
      }

      if (msg.seq <= conn.lastSentSeq) {
        wsMetrics.duplicatesSuppressed += 1;
        continue;
      }

      if (msg.seq > conn.lastSentSeq + 1) {
        wsMetrics.sequenceGapsDetected += 1;
        const missing = await fetchBallsRange(conn.matchId, conn.lastSentSeq, msg.seq - 1);
        for (const m of missing) {
          if (isConnectionClosed(conn)) {
            return;
          }
          if (m.seq > conn.lastSentSeq && sendJson(conn, JSON.stringify(m))) {
            conn.lastSentSeq = m.seq;
            replayedCount += 1;
            wsMetrics.eventsDelivered += 1;
          }
        }
      }

      if (msg.seq > conn.lastSentSeq && sendJson(conn, JSON.stringify(msg))) {
        conn.lastSentSeq = msg.seq;
        replayedCount += 1;
        wsMetrics.eventsDelivered += 1;
      }
    }
  }

  if (isConnectionClosed(conn)) {
    return;
  }

  // Transition into live streaming mode strictly AFTER replay and buffer drain finish.
  conn.mode = 'live';

  const durationMs = Date.now() - startedAt;
  wsMetrics.replaysCompleted += 1;
  wsMetrics.lastReplayDurationMs = durationMs;
  wsMetrics.lastReplayBacklogSize = replayedCount;

  const completeMsg: WsReplayCompleteMessage = {
    type: 'replay.complete',
    matchId: conn.matchId,
    fromSeq,
    toSeq: conn.lastSentSeq,
    count: replayedCount,
    serverTime: new Date().toISOString(),
  };
  sendJson(conn, JSON.stringify(completeMsg));
}
