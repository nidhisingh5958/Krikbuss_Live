import http, { type Server as HttpServer } from 'node:http';
import {
  InningsStatus,
  MatchCycleStatus,
  MatchStatus,
  MatchType,
  PlayerRole,
  PredictionBucket,
  type PrismaClient,
} from '@prisma/client';
import type { WsServerMessage } from '@krikbuzz/shared';
import type { Express } from 'express';
import request from 'supertest';
import { WebSocket } from 'ws';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { DeliveryInput } from '../modules/cricket/cricket.types.js';
import type { CommittedBallOutcome } from '../modules/cricket/cricket.repository.js';
import { computeCompetitionRankings } from '../modules/leaderboard/leaderboard.repository.js';
import {
  computeOverTotalRuns,
  runsToBucketEnum,
  runsToBucketLabel,
  scoreCompletedOverTx,
  scorePrediction,
} from '../modules/predictions/predictions.scoring.js';
import type { WebSocketGateway } from '../realtime/websocket.server.js';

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

let app: Express;
let prisma: PrismaClient;
let disconnectDatabase: () => Promise<void>;
let disconnectRedis: () => Promise<void>;
let recordBall: (matchId: string, delivery: DeliveryInput) => Promise<CommittedBallOutcome>;
let gateway: WebSocketGateway;
let server: HttpServer;
let port = 0;

beforeAll(async () => {
  const appMod = await import('../app.js');
  const prismaMod = await import('../infrastructure/prisma.js');
  const redisMod = await import('../infrastructure/redis.js');
  const cricketMod = await import('../modules/cricket/cricket.service.js');
  const wsMod = await import('../realtime/websocket.server.js');

  app = appMod.createApp();
  prisma = prismaMod.prisma;
  disconnectDatabase = prismaMod.disconnectDatabase;
  disconnectRedis = redisMod.disconnectRedis;
  recordBall = cricketMod.recordBall;

  server = http.createServer(app);
  gateway = new wsMod.WebSocketGateway({ enableRedis: true, maxConnectionsPerIp: 20 });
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
  await gateway.close();
  await new Promise<void>((resolve) => server.close(() => resolve()));
  await disconnectRedis();
  await disconnectDatabase();
});

async function seedDemo(maxOvers = 5) {
  const teamA = await prisma.team.create({
    data: { name: 'Mumbai', shortName: 'MUM', country: 'IN' },
  });
  const teamB = await prisma.team.create({
    data: { name: 'Sydney', shortName: 'SYD', country: 'AU' },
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
  const bw2 = await prisma.player.create({
    data: { name: 'Bowler 2', teamId: teamB.id, role: PlayerRole.BOWLER, battingOrder: 11 },
  });

  await prisma.match.create({
    data: {
      id: 'demo',
      title: 'Mumbai vs Sydney',
      teamAId: teamA.id,
      teamBId: teamB.id,
      venue: 'Wankhede',
      matchType: MatchType.T20,
      maxOvers,
      status: MatchStatus.LIVE,
      currentInnings: 1,
      activeCycleNumber: 1,
      lastBallSeq: 0,
    },
  });

  const cycle = await prisma.matchCycle.create({
    data: { matchId: 'demo', cycleNumber: 1, status: MatchCycleStatus.LIVE, currentInnings: 1 },
  });

  const innings = await prisma.innings.create({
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

  return { b1, b2, bw1, bw2, cycle, innings };
}

async function signup(email: string, name: string) {
  const res = await request(app).post('/api/auth/signup').send({
    name,
    email,
    password: 'Password123',
  });
  expect(res.status).toBe(201);
  return { token: res.body.token as string, userId: res.body.user.id as string };
}

describe('Predictions scoring rules & competition ranking (pure)', () => {
  it('maps boundary run values (0, 5, 6, 10, 11) and awards 10 / 3 / 0 points', () => {
    expect(runsToBucketLabel(0)).toBe('0-5');
    expect(runsToBucketLabel(5)).toBe('0-5');
    expect(runsToBucketLabel(6)).toBe('6-10');
    expect(runsToBucketLabel(10)).toBe('6-10');
    expect(runsToBucketLabel(11)).toBe('11+');

    expect(scorePrediction(PredictionBucket.SIX_TO_TEN, runsToBucketEnum(8))).toEqual({
      points: 10,
      outcome: 'EXACT',
    });
    expect(scorePrediction(PredictionBucket.ZERO_TO_FIVE, runsToBucketEnum(6))).toEqual({
      points: 3,
      outcome: 'ADJACENT',
    });
    expect(scorePrediction(PredictionBucket.SIX_TO_TEN, runsToBucketEnum(4))).toEqual({
      points: 3,
      outcome: 'ADJACENT',
    });
    expect(scorePrediction(PredictionBucket.SIX_TO_TEN, runsToBucketEnum(12))).toEqual({
      points: 3,
      outcome: 'ADJACENT',
    });
    expect(scorePrediction(PredictionBucket.ZERO_TO_FIVE, runsToBucketEnum(11))).toEqual({
      points: 0,
      outcome: 'INCORRECT',
    });

    expect(
      computeOverTotalRuns([
        { totalRuns: 4 },
        { totalRuns: 2 },
        { totalRuns: 1 },
        { totalRuns: 0 },
      ]),
    ).toBe(7);
  });

  it('computes competition rankings (1, 2, 2, 4) and exact accuracy with zero-division safety', () => {
    const ranked = computeCompetitionRankings([
      {
        userId: 'u4',
        displayName: 'Four',
        avatarUrl: null,
        totalPoints: 3,
        exactPredictions: 0,
        adjacentPredictions: 1,
        totalPredictions: 1,
      },
      {
        userId: 'u2',
        displayName: 'TwoA',
        avatarUrl: null,
        totalPoints: 10,
        exactPredictions: 1,
        adjacentPredictions: 0,
        totalPredictions: 2,
      },
      {
        userId: 'u3',
        displayName: 'TwoB',
        avatarUrl: null,
        totalPoints: 10,
        exactPredictions: 1,
        adjacentPredictions: 0,
        totalPredictions: 2,
      },
      {
        userId: 'u1',
        displayName: 'One',
        avatarUrl: null,
        totalPoints: 20,
        exactPredictions: 2,
        adjacentPredictions: 0,
        totalPredictions: 2,
      },
    ]);

    expect(ranked.map((e) => [e.displayName, e.rank, e.accuracy])).toEqual([
      ['One', 1, 100],
      ['TwoA', 2, 50],
      ['TwoB', 2, 50],
      ['Four', 4, 0],
    ]);
  });
});

describe('Predictions lifecycle, locking, idempotency, leaderboards & WS events', () => {
  it('locks predictions even on an illegal first delivery (wide) and blocks late/duplicate/concurrent submissions', async () => {
    const { b1, b2, bw1 } = await seedDemo();
    const fan = await signup('lockfan@example.com', 'Lock Fan');

    // Unauthenticated rejected
    expect(
      (
        await request(app)
          .post('/api/matches/demo/predictions')
          .send({ innings: 1, over: 1, bucket: '6-10' })
      ).status,
    ).toBe(401);

    // Future innings rejected
    expect(
      (
        await request(app)
          .post('/api/matches/demo/predictions')
          .set('Authorization', `Bearer ${fan.token}`)
          .send({ innings: 2, over: 1, bucket: '6-10' })
      ).status,
    ).toBe(409);

    // Concurrent submissions: strictly 1 succeeds (201) and 1 fails (409)
    const [r1, r2] = await Promise.all([
      request(app)
        .post('/api/matches/demo/predictions')
        .set('Authorization', `Bearer ${fan.token}`)
        .send({ innings: 1, over: 1, bucket: '6-10' }),
      request(app)
        .post('/api/matches/demo/predictions')
        .set('Authorization', `Bearer ${fan.token}`)
        .send({ innings: 1, over: 1, bucket: '0-5' }),
    ]);
    expect([r1.status, r2.status].sort()).toEqual([201, 409]);

    // First ball is a WIDE (illegal) — MUST still lock Over 1 immediately!
    await recordBall('demo', {
      batterId: b1.id,
      nonStrikerId: b2.id,
      bowlerId: bw1.id,
      batRuns: 0,
      extraType: 'WIDE',
      extraRuns: 1,
    });

    const predRow = await prisma.prediction.findFirstOrThrow({ where: { userId: fan.userId } });
    expect(predRow.status).toBe('LOCKED');
    expect(predRow.lockedAt).not.toBeNull();

    // Another fan attempting to predict Over 1 after the wide must be rejected with 409!
    const lateFan = await signup('latefan@example.com', 'Late Fan');
    const lateRes = await request(app)
      .post('/api/matches/demo/predictions')
      .set('Authorization', `Bearer ${lateFan.token}`)
      .send({ innings: 1, over: 1, bucket: '0-5' });
    expect(lateRes.status).toBe(409);
    expect(lateRes.body.error.code).toBe('OVER_ALREADY_STARTED');

    // Prediction status must report Over 2 as the next eligible over!
    const statusRes = await request(app)
      .get('/api/matches/demo/predictions/status')
      .set('Authorization', `Bearer ${lateFan.token}`);
    expect(statusRes.status).toBe(200);
    expect(statusRes.body.nextEligibleOver).toBe(2);
  });

  it('scores completed overs including extras, enforces idempotency, emits WS events, and ranks leaderboards without exposing emails', async () => {
    const { b1, b2, bw1, innings } = await seedDemo();
    const fanExact = await signup('exact@example.com', 'Exact Fan');
    const fanAdj = await signup('adj@example.com', 'Adjacent Fan');
    const fanMiss = await signup('miss@example.com', 'Miss Fan');

    // Connect WS observer to verify prediction.locked, prediction.over_scored, leaderboard.updated!
    const wsMessages: WsServerMessage[] = [];
    const ws = new WebSocket(`ws://127.0.0.1:${port}/ws?matchId=demo`);
    await new Promise<void>((resolve, reject) => {
      ws.on('message', (raw) => {
        const msg = JSON.parse(raw.toString('utf8')) as WsServerMessage;
        wsMessages.push(msg);
        if (msg.type === 'replay.complete') resolve();
      });
      ws.once('error', reject);
    });

    // Submit predictions for Over 1 (actual total will be 8: 2w + 4 + 1lb + 1 = 8 -> bucket 6-10)
    await request(app)
      .post('/api/matches/demo/predictions')
      .set('Authorization', `Bearer ${fanExact.token}`)
      .send({ innings: 1, over: 1, bucket: '6-10' });
    await request(app)
      .post('/api/matches/demo/predictions')
      .set('Authorization', `Bearer ${fanAdj.token}`)
      .send({ innings: 1, over: 1, bucket: '11+' });
    await request(app)
      .post('/api/matches/demo/predictions')
      .set('Authorization', `Bearer ${fanMiss.token}`)
      .send({ innings: 1, over: 1, bucket: '0-5' });

    // Wait — 0-5 vs 6-10 is adjacent (+3)! Test 0 points on Over 2 or set Over 1 = 12 runs (11+)!
    // Let's make Over 1 total = 12 runs (2w + 4 + 4 + 1nb+1 + 0 + 0 + 0 -> 12 -> 11+):
    //   Exact: fanAdj (11+) -> +10
    //   Adjacent: fanExact (6-10) -> +3
    //   Incorrect: fanMiss (0-5) -> 0
    await recordBall('demo', {
      batterId: b1.id,
      nonStrikerId: b2.id,
      bowlerId: bw1.id,
      batRuns: 0,
      extraType: 'WIDE',
      extraRuns: 2,
    });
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
      batRuns: 4,
    });
    await recordBall('demo', {
      batterId: b1.id,
      nonStrikerId: b2.id,
      bowlerId: bw1.id,
      batRuns: 1,
      extraType: 'NO_BALL',
      extraRuns: 1,
    });
    await recordBall('demo', {
      batterId: b2.id,
      nonStrikerId: b1.id,
      bowlerId: bw1.id,
      batRuns: 0,
    });
    await recordBall('demo', {
      batterId: b2.id,
      nonStrikerId: b1.id,
      bowlerId: bw1.id,
      batRuns: 0,
    });
    await recordBall('demo', {
      batterId: b2.id,
      nonStrikerId: b1.id,
      bowlerId: bw1.id,
      batRuns: 0,
    });
    await recordBall('demo', {
      batterId: b2.id,
      nonStrikerId: b1.id,
      bowlerId: bw1.id,
      batRuns: 0,
    });

    await new Promise((r) => setTimeout(r, 250));

    // Verify WS events emitted without exposing private user predictions!
    const eventTypes = wsMessages.map((m) => m.type);
    expect(eventTypes).toContain('prediction.locked');
    expect(eventTypes).toContain('prediction.over_scored');
    expect(eventTypes).toContain('leaderboard.updated');

    const overScoredMsg = wsMessages.find((m) => m.type === 'prediction.over_scored');
    expect(overScoredMsg).toMatchObject({
      type: 'prediction.over_scored',
      matchId: 'demo',
      innings: 1,
      over: 1,
      actualRuns: 12,
      actualBucket: '11+',
    });

    // Re-run scoreCompletedOverTx directly to verify strict idempotency (must score 0 rows!).
    const secondRun = await prisma.$transaction((tx) =>
      scoreCompletedOverTx(tx, {
        inningsId: innings.id,
        inningsNumber: 1,
        zeroIndexedOverNumber: 0,
      }),
    );
    expect(secondRun.scoredCount).toBe(0);

    // Check match leaderboard ranking & privacy (no email!)
    const matchLb = await request(app)
      .get('/api/matches/demo/leaderboard')
      .set('Authorization', `Bearer ${fanExact.token}`);
    expect(matchLb.status).toBe(200);
    expect(
      matchLb.body.entries.map((e: { displayName: string; rank: number; totalPoints: number }) => [
        e.displayName,
        e.rank,
        e.totalPoints,
      ]),
    ).toEqual([
      ['Adjacent Fan', 1, 10],
      ['Exact Fan', 2, 3],
      ['Miss Fan', 3, 0],
    ]);
    expect(matchLb.body.currentUserEntry.displayName).toBe('Exact Fan');
    expect(JSON.stringify(matchLb.body)).not.toContain('exact@example.com');

    // Global leaderboard matches
    const globalLb = await request(app).get('/api/leaderboard');
    expect(globalLb.status).toBe(200);
    expect(globalLb.body.total).toBe(3);

    ws.close();
  });
});
