import http, { type Server as HttpServer } from 'node:http';
import {
  InningsStatus,
  MatchCycleStatus,
  MatchStatus,
  MatchType,
  PlayerRole,
  type PrismaClient,
} from '@prisma/client';
import type { WsBallMessage, WsServerMessage } from '@krikbuzz/shared';
import { WebSocket } from 'ws';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { matchBallsChannel } from '../infrastructure/redis/redis.client.js';
import type { RedisPublisher } from '../infrastructure/redis/redis.pub.js';
import type { RedisSubscriber } from '../infrastructure/redis/redis.sub.js';
import type { DeliveryInput } from '../modules/cricket/cricket.types.js';
import type { CommittedBallOutcome } from '../modules/cricket/cricket.repository.js';
import type { WebSocketGateway } from '../realtime/websocket.server.js';
import type { RedisBallBroadcastPayload } from '../realtime/websocket.types.js';

process.env.NODE_ENV = 'test';
process.env.LOG_LEVEL = 'silent';
process.env.SIMULATOR_ENABLED = 'false';
process.env.JWT_SECRET = 'test-jwt-secret-value-at-least-32-chars-long';
process.env.JWT_EXPIRES_IN = '1h';
process.env.WEB_URL = 'http://localhost:3000';
process.env.DATABASE_URL =
  process.env.TEST_DATABASE_URL ??
  'postgresql://krikbuzz:change_me_local_postgres_password@localhost:5432/krikbuzz_test?schema=public';
process.env.REDIS_URL = process.env.TEST_REDIS_URL ?? 'redis://localhost:6380';

let prisma: PrismaClient;
let disconnectDatabase: () => Promise<void>;
let disconnectRedis: () => Promise<void>;
let recordBall: (matchId: string, delivery: DeliveryInput) => Promise<CommittedBallOutcome>;
let cricketEventBus: { removeAllListeners: () => void };
let GatewayClass: new (opts?: Record<string, unknown>) => WebSocketGateway;
let issueWsTicket: (userId: string, role: 'FAN' | 'ADMIN') => Promise<string>;
let redisPublisher: RedisPublisher;
let redisSubscriber: RedisSubscriber;
let wsMetrics: { invalidRedisPayloads: number; reset: () => void };

let server: HttpServer;
let gateway: WebSocketGateway;
let port = 0;

function openWs(
  query: string,
  headers: Record<string, string> = {},
): Promise<{
  ws: WebSocket;
  messages: WsServerMessage[];
  waitFor: (pred: (m: WsServerMessage) => boolean, timeoutMs?: number) => Promise<WsServerMessage>;
}> {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(`ws://127.0.0.1:${port}/ws?${query}`, { headers });
    const messages: WsServerMessage[] = [];
    const waiters: Array<{
      pred: (m: WsServerMessage) => boolean;
      resolve: (m: WsServerMessage) => void;
      timer: NodeJS.Timeout;
    }> = [];

    ws.on('message', (raw) => {
      const msg = JSON.parse(raw.toString('utf8')) as WsServerMessage;
      messages.push(msg);
      for (let i = waiters.length - 1; i >= 0; i--) {
        const w = waiters[i]!;
        if (w.pred(msg)) {
          clearTimeout(w.timer);
          waiters.splice(i, 1);
          w.resolve(msg);
        }
      }
    });

    const waitFor = (pred: (m: WsServerMessage) => boolean, timeoutMs = 4000) => {
      const found = messages.find(pred);
      if (found) {
        return Promise.resolve(found);
      }
      return new Promise<WsServerMessage>((res, rej) => {
        const timer = setTimeout(() => {
          rej(
            new Error(
              `Timed out waiting for WS message; received=${JSON.stringify(messages.map((m) => m.type))}`,
            ),
          );
        }, timeoutMs);
        waiters.push({ pred, resolve: res, timer });
      });
    };

    ws.once('open', () => resolve({ ws, messages, waitFor }));
    ws.once('error', reject);
  });
}

async function seedMatch(matchId = 'demo') {
  const teamA = await prisma.team.create({
    data: { name: 'Alpha XI', shortName: 'ALP', country: 'India' },
  });
  const teamB = await prisma.team.create({
    data: { name: 'Beta XI', shortName: 'BET', country: 'Australia' },
  });

  const b1 = await prisma.player.create({
    data: { name: 'Batter 1', teamId: teamA.id, role: PlayerRole.BATTER, battingOrder: 1 },
  });
  const b2 = await prisma.player.create({
    data: { name: 'Batter 2', teamId: teamA.id, role: PlayerRole.BATTER, battingOrder: 2 },
  });
  const bw1 = await prisma.player.create({
    data: { name: 'Bowler 1', teamId: teamB.id, role: PlayerRole.BOWLER, battingOrder: 10 },
  });

  await prisma.match.create({
    data: {
      id: matchId,
      title: 'Alpha vs Beta',
      teamAId: teamA.id,
      teamBId: teamB.id,
      venue: 'Test Venue',
      matchType: MatchType.T20,
      maxOvers: 5,
      status: MatchStatus.LIVE,
      currentInnings: 1,
      activeCycleNumber: 1,
      lastBallSeq: 0,
    },
  });

  const cycle = await prisma.matchCycle.create({
    data: { matchId, cycleNumber: 1, status: MatchCycleStatus.LIVE, currentInnings: 1 },
  });

  await prisma.innings.create({
    data: {
      matchId,
      cycleId: cycle.id,
      inningsNumber: 1,
      battingTeamId: teamA.id,
      bowlingTeamId: teamB.id,
      strikerId: b1.id,
      nonStrikerId: b2.id,
      currentBowlerId: bw1.id,
      status: InningsStatus.IN_PROGRESS,
    },
  });

  return { b1, b2, bw1, teamA, teamB, cycle };
}

beforeAll(async () => {
  const prismaMod = await import('../infrastructure/prisma.js');
  const redisMod = await import('../infrastructure/redis.js');
  const cricketMod = await import('../modules/cricket/cricket.service.js');
  const eventsMod = await import('../modules/cricket/cricket.events.js');
  const wsMod = await import('../realtime/websocket.server.js');
  const ticketMod = await import('../modules/auth/ws-ticket.service.js');
  const pubMod = await import('../infrastructure/redis/redis.pub.js');
  const subMod = await import('../infrastructure/redis/redis.sub.js');
  const metricsMod = await import('../realtime/websocket.metrics.js');

  prisma = prismaMod.prisma;
  disconnectDatabase = prismaMod.disconnectDatabase;
  disconnectRedis = redisMod.disconnectRedis;
  recordBall = cricketMod.recordBall;
  cricketEventBus = eventsMod.cricketEventBus;
  GatewayClass = wsMod.WebSocketGateway;
  issueWsTicket = ticketMod.issueWsTicket;
  redisPublisher = pubMod.redisPublisher;
  redisSubscriber = subMod.redisSubscriber;
  wsMetrics = metricsMod.wsMetrics;

  server = http.createServer();
  gateway = new GatewayClass({
    enableRedis: true,
    heartbeatIntervalMs: 600,
    clientTimeoutMs: 2500,
    maxConnectionsPerIp: 50,
  });
  await gateway.attach(server);

  await new Promise<void>((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      port = typeof addr === 'object' && addr ? addr.port : 0;
      resolve();
    });
  });
});

beforeEach(async () => {
  wsMetrics.reset();
  await prisma.simulatorLock.deleteMany();
  await prisma.commentary.deleteMany();
  await prisma.chatMessage.deleteMany();
  await prisma.prediction.deleteMany();
  await prisma.ball.deleteMany();
  await prisma.innings.deleteMany();
  await prisma.matchCycle.deleteMany();
  await prisma.match.deleteMany();
  await prisma.player.deleteMany();
  await prisma.team.deleteMany();
  await prisma.user.deleteMany();
});

afterAll(async () => {
  cricketEventBus.removeAllListeners();
  await gateway.close();
  await new Promise<void>((resolve) => server.close(() => resolve()));
  await disconnectRedis();
  await disconnectDatabase();
});

describe('WebSocket Real-Time, Replay & Redis Pub/Sub', () => {
  it('connects, validates invalid match, rejects invalid origin and invalid tickets/tokens', async () => {
    await seedMatch('demo');

    // Valid anonymous public read-only connection
    const ok = await openWs('matchId=demo');
    const ack = await ok.waitFor((m) => m.type === 'connected');
    expect(ack).toMatchObject({ type: 'connected', matchId: 'demo', lastSeq: 0 });
    await ok.waitFor((m) => m.type === 'replay.complete');

    // Read-only enforcement: mutating message returns error
    ok.ws.send(JSON.stringify({ type: 'simulate', action: 'step' }));
    const roErr = await ok.waitFor((m) => m.type === 'error');
    expect(roErr).toMatchObject({ type: 'error', code: 'READ_ONLY_CONNECTION' });

    // Ping/pong supported
    ok.ws.send(JSON.stringify({ type: 'ping' }));
    await ok.waitFor((m) => m.type === 'pong');
    ok.ws.close();

    // Invalid match ID
    const badMatch = await openWs('matchId=nonexistent');
    const errMsg = await badMatch.waitFor((m) => m.type === 'error');
    expect(errMsg).toMatchObject({ type: 'error', code: 'INVALID_MATCH' });

    // Invalid ticket
    const badTicket = await openWs('matchId=demo&ticket=bogus-ticket');
    const ticketErr = await badTicket.waitFor((m) => m.type === 'error');
    expect(ticketErr).toMatchObject({ type: 'error', code: 'UNAUTHORIZED' });

    // Valid single-use ticket (second use must fail!)
    const user = await prisma.user.create({
      data: { name: 'WS Fan', email: 'wsfan@example.com', passwordHash: 'hash', role: 'FAN' },
    });
    const ticket = await issueWsTicket(user.id, 'FAN');
    const goodTicket = await openWs(`matchId=demo&ticket=${ticket}`);
    await goodTicket.waitFor((m) => m.type === 'connected');
    goodTicket.ws.close();

    const reusedTicket = await openWs(`matchId=demo&ticket=${ticket}`);
    const reuseErr = await reusedTicket.waitFor((m) => m.type === 'error');
    expect(reuseErr).toMatchObject({ type: 'error', code: 'UNAUTHORIZED' });

    // Disallowed Origin rejected with HTTP 403 on upgrade
    await expect(openWs('matchId=demo', { Origin: 'https://evil.example.com' })).rejects.toThrow(
      /403/,
    );
  });

  it('broadcasts live persisted balls via Redis Pub/Sub to multiple clients in ascending order (<1s)', async () => {
    const { b1, b2, bw1 } = await seedMatch('demo');

    const c1 = await openWs('matchId=demo');
    const c2 = await openWs('matchId=demo');
    await Promise.all([
      c1.waitFor((m) => m.type === 'replay.complete'),
      c2.waitFor((m) => m.type === 'replay.complete'),
    ]);

    const t0 = Date.now();
    await recordBall('demo', {
      batterId: b1.id,
      nonStrikerId: b2.id,
      bowlerId: bw1.id,
      batRuns: 4,
    });
    await recordBall('demo', {
      batterId: b1.id,
      nonStrikerId: b2.id,
      bowlerId: bw1.id,
      batRuns: 2,
    });

    const [c1b2, c2b2] = await Promise.all([
      c1.waitFor((m) => m.type === 'ball' && m.seq === 2),
      c2.waitFor((m) => m.type === 'ball' && m.seq === 2),
    ]);
    const elapsed = Date.now() - t0;

    expect(elapsed).toBeLessThan(1000);
    expect((c1b2 as WsBallMessage).ball.batRuns).toBe(2);
    expect((c2b2 as WsBallMessage).scorecard?.totalRuns).toBe(6);

    const c1Seqs = c1.messages
      .filter((m) => m.type === 'ball')
      .map((m) => (m as WsBallMessage).seq);
    const c2Seqs = c2.messages
      .filter((m) => m.type === 'ball')
      .map((m) => (m as WsBallMessage).seq);
    expect(c1Seqs).toEqual([1, 2]);
    expect(c2Seqs).toEqual([1, 2]);

    c1.ws.close();
    c2.ws.close();
  });

  it('replays missed balls strictly ascending before transitioning to live and suppresses duplicates', async () => {
    const { b1, b2, bw1 } = await seedMatch('demo');

    for (let i = 0; i < 4; i++) {
      await recordBall('demo', {
        batterId: b1.id,
        nonStrikerId: b2.id,
        bowlerId: bw1.id,
        batRuns: 0,
      });
    }

    // Reconnect from since=1 -> must receive 2, 3, 4 THEN replay.complete, then live 5!
    const client = await openWs('matchId=demo&since=1');
    const replayDone = await client.waitFor((m) => m.type === 'replay.complete');
    expect(replayDone).toMatchObject({ type: 'replay.complete', fromSeq: 1, toSeq: 4, count: 3 });

    const preLiveSeqs = client.messages
      .filter((m) => m.type === 'ball')
      .map((m) => (m as WsBallMessage).seq);
    expect(preLiveSeqs).toEqual([2, 3, 4]);

    // Deliver seq 5 live
    await recordBall('demo', {
      batterId: b1.id,
      nonStrikerId: b2.id,
      bowlerId: bw1.id,
      batRuns: 6,
    });
    await client.waitFor((m) => m.type === 'ball' && m.seq === 5);

    // Push a duplicate seq 5 and malformed JSON onto Redis channel — both must be safely ignored.
    const dupPayload: RedisBallBroadcastPayload = {
      eventId: 'dup-evt',
      type: 'ball',
      matchId: 'demo',
      cycleId: 'c1',
      seq: 5,
      ball: (client.messages.find((m) => m.type === 'ball' && m.seq === 5) as WsBallMessage).ball,
      scorecard: null,
      publishedAt: new Date().toISOString(),
    };
    await redisPublisher.publishMatchBall('demo', JSON.stringify(dupPayload));
    await redisPublisher.publishMatchBall('demo', '{not-valid-json');
    await new Promise((r) => setTimeout(r, 150));

    const allSeqs = client.messages
      .filter((m) => m.type === 'ball')
      .map((m) => (m as WsBallMessage).seq);
    expect(allSeqs).toEqual([2, 3, 4, 5]);
    expect(wsMetrics.invalidRedisPayloads).toBeGreaterThanOrEqual(1);

    // Empty replay when already caught up at since=5
    const caughtUp = await openWs('matchId=demo&since=5');
    const emptyDone = await caughtUp.waitFor((m) => m.type === 'replay.complete');
    expect(emptyDone).toMatchObject({ type: 'replay.complete', count: 0, toSeq: 5 });

    client.ws.close();
    caughtUp.ws.close();
  });

  it('buffers concurrent live balls arriving during replay and delivers them strictly in order (race condition)', async () => {
    const { b1, b2, bw1 } = await seedMatch('demo');

    for (let i = 0; i < 15; i++) {
      await recordBall('demo', {
        batterId: b1.id,
        nonStrikerId: b2.id,
        bowlerId: bw1.id,
        batRuns: 0,
      });
    }

    // Fire connect(since=0) and record new balls concurrently!
    const connectPromise = openWs('matchId=demo&since=0');
    const ballWrites = (async () => {
      await new Promise((r) => setTimeout(r, 5));
      await recordBall('demo', {
        batterId: b1.id,
        nonStrikerId: b2.id,
        bowlerId: bw1.id,
        batRuns: 1,
      });
      await recordBall('demo', {
        batterId: b2.id,
        nonStrikerId: b1.id,
        bowlerId: bw1.id,
        batRuns: 4,
      });
    })();

    const client = await connectPromise;
    await ballWrites;
    await client.waitFor((m) => m.type === 'ball' && m.seq === 17);

    const seqs = client.messages
      .filter((m) => m.type === 'ball')
      .map((m) => (m as WsBallMessage).seq);
    expect(seqs).toEqual(Array.from({ length: 17 }, (_, i) => i + 1));

    client.ws.close();
  });

  it('cleans up disconnected clients from registry and verifies Redis channel subscription tracking', async () => {
    await seedMatch('demo');

    const c = await openWs('matchId=demo');
    await c.waitFor((m) => m.type === 'replay.complete');
    expect(gateway.getRegistry().getMatchConnectionCount('demo')).toBe(1);
    expect(redisSubscriber.getStats().subscribedChannels).toBe(1);
    expect(matchBallsChannel('demo')).toBe('krikbuzz:match:demo:balls');

    c.ws.close();
    await new Promise((r) => setTimeout(r, 150));

    expect(gateway.getRegistry().getMatchConnectionCount('demo')).toBe(0);
    expect(redisSubscriber.getStats().subscribedChannels).toBe(0);
  });
});
