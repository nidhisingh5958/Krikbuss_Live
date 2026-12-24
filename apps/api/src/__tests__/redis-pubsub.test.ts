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
import { RedisPublisher } from '../infrastructure/redis/redis.pub.js';
import { RedisSubscriber } from '../infrastructure/redis/redis.sub.js';
import type { WebSocketGateway } from '../realtime/websocket.server.js';
import type { RedisBallBroadcastPayload } from '../realtime/websocket.types.js';

process.env.NODE_ENV = 'test';
process.env.LOG_LEVEL = 'silent';
process.env.SIMULATOR_ENABLED = 'false';
process.env.JWT_SECRET = 'test-jwt-secret-value-at-least-32-chars-long';
process.env.WEB_URL = 'http://localhost:3000';
process.env.DATABASE_URL =
  process.env.TEST_DATABASE_URL ??
  'postgresql://krikbuzz:change_me_local_postgres_password@localhost:5432/krikbuzz_test?schema=public';
process.env.REDIS_URL = process.env.TEST_REDIS_URL ?? 'redis://localhost:6380';

let prisma: PrismaClient;
let disconnectDatabase: () => Promise<void>;
let GatewayClass: new (opts?: Record<string, unknown>) => WebSocketGateway;

let pubA: RedisPublisher;
let subB: RedisSubscriber;
let serverB: HttpServer;
let gatewayB: WebSocketGateway;
let portB = 0;

beforeAll(async () => {
  const prismaMod = await import('../infrastructure/prisma.js');
  const wsMod = await import('../realtime/websocket.server.js');
  prisma = prismaMod.prisma;
  disconnectDatabase = prismaMod.disconnectDatabase;
  GatewayClass = wsMod.WebSocketGateway;

  pubA = new RedisPublisher();
  subB = new RedisSubscriber();
  await Promise.all([pubA.connect(), subB.connect()]);

  serverB = http.createServer();
  // Instance B runs with local Redis disabled internally and wired directly to `subB`
  // so this test proves genuine cross-instance Redis Pub/Sub fanout!
  gatewayB = new GatewayClass({ enableRedis: false, maxConnectionsPerIp: 20 });
  await gatewayB.attach(serverB);

  subB.onMessage((matchId, raw) => {
    gatewayB.handleRedisMessage(matchId, raw);
  });

  await new Promise<void>((resolve) => {
    serverB.listen(0, '127.0.0.1', () => {
      const addr = serverB.address();
      portB = typeof addr === 'object' && addr ? addr.port : 0;
      resolve();
    });
  });
});

beforeEach(async () => {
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
});

afterAll(async () => {
  await gatewayB.close();
  await new Promise<void>((resolve) => serverB.close(() => resolve()));
  await Promise.allSettled([subB.close(), pubA.close()]);
  await disconnectDatabase();
});

describe('Redis Pub/Sub cross-instance fan-out', () => {
  it('delivers balls published on Instance A to WebSocket clients connected on Instance B', async () => {
    const teamA = await prisma.team.create({
      data: { name: 'A', shortName: 'TA1', country: 'IN' },
    });
    const teamB = await prisma.team.create({
      data: { name: 'B', shortName: 'TB1', country: 'AU' },
    });
    const b1 = await prisma.player.create({
      data: { name: 'P1', teamId: teamA.id, role: PlayerRole.BATTER, battingOrder: 1 },
    });
    const b2 = await prisma.player.create({
      data: { name: 'P2', teamId: teamA.id, role: PlayerRole.BATTER, battingOrder: 2 },
    });
    const bw1 = await prisma.player.create({
      data: { name: 'P3', teamId: teamB.id, role: PlayerRole.BOWLER, battingOrder: 10 },
    });
    await prisma.match.create({
      data: {
        id: 'demo',
        title: 'Cross Instance',
        teamAId: teamA.id,
        teamBId: teamB.id,
        venue: 'Venue',
        matchType: MatchType.T20,
        status: MatchStatus.LIVE,
        currentInnings: 1,
        activeCycleNumber: 1,
        lastBallSeq: 0,
      },
    });
    const cycle = await prisma.matchCycle.create({
      data: { matchId: 'demo', cycleNumber: 1, status: MatchCycleStatus.LIVE, currentInnings: 1 },
    });
    await prisma.innings.create({
      data: {
        matchId: 'demo',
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

    await subB.acquireMatchChannel('demo');
    expect(matchBallsChannel('demo')).toBe('krikbuzz:match:demo:balls');

    const received: WsServerMessage[] = [];
    const ws = new WebSocket(`ws://127.0.0.1:${portB}/ws?matchId=demo`);

    await new Promise<void>((resolve, reject) => {
      ws.on('message', (raw) => {
        const msg = JSON.parse(raw.toString('utf8')) as WsServerMessage;
        received.push(msg);
        if (msg.type === 'replay.complete') resolve();
      });
      ws.once('error', reject);
    });

    const ballMsgPromise = new Promise<WsBallMessage>((resolve, reject) => {
      const t = setTimeout(
        () => reject(new Error('Timed out waiting for cross-instance ball')),
        3000,
      );
      ws.on('message', (raw) => {
        const msg = JSON.parse(raw.toString('utf8')) as WsServerMessage;
        if (msg.type === 'ball' && msg.seq === 1) {
          clearTimeout(t);
          resolve(msg);
        }
      });
    });

    const payload: RedisBallBroadcastPayload = {
      eventId: 'cross-1',
      type: 'ball',
      matchId: 'demo',
      cycleId: cycle.id,
      seq: 1,
      ball: {
        id: 'ball-cross-1',
        matchId: 'demo',
        cycleId: cycle.id,
        inningsId: 'inn-1',
        inningsNumber: 1,
        seq: 1,
        overNumber: 0,
        ballNumber: 1,
        deliveryNumber: 1,
        batter: { id: b1.id, name: b1.name },
        nonStriker: { id: b2.id, name: b2.name },
        bowler: { id: bw1.id, name: bw1.name },
        batRuns: 4,
        extraRuns: 0,
        totalRuns: 4,
        extraType: 'NONE',
        isLegal: true,
        isWicket: false,
        wicketType: null,
        dismissedPlayer: null,
        fielder: null,
        commentary: 'Cross-instance boundary!',
        createdAt: new Date().toISOString(),
      },
      scorecard: null,
      publishedAt: new Date().toISOString(),
    };

    const ok = await pubA.publishMatchBall('demo', JSON.stringify(payload));
    expect(ok).toBe(true);

    const delivered = await ballMsgPromise;
    expect(delivered.seq).toBe(1);
    expect(delivered.ball.commentary).toBe('Cross-instance boundary!');

    ws.close();
    await subB.releaseMatchChannel('demo');
  });
});
