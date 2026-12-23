import {
  InningsStatus,
  MatchCycleStatus,
  MatchStatus,
  MatchType,
  PlayerRole,
  type PrismaClient,
} from '@prisma/client';
import type { Express } from 'express';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { BallCreatedListener } from '../modules/cricket/cricket.events.js';
import type { CommittedBallOutcome } from '../modules/cricket/cricket.repository.js';
import type { DeliveryInput } from '../modules/cricket/cricket.types.js';
import type { SimulatorService } from '../modules/simulator/simulator.service.js';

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
let hashPassword: (pw: string) => Promise<string>;
let recordBall: (matchId: string, delivery: DeliveryInput) => Promise<CommittedBallOutcome>;
let cricketEventBus: {
  onBallCreated: (listener: BallCreatedListener) => () => void;
  removeAllListeners: () => void;
};
let simulatorService: SimulatorService;
let SimulatorServiceClass: new () => SimulatorService;

beforeAll(async () => {
  const appMod = await import('../app.js');
  const prismaMod = await import('../infrastructure/prisma.js');
  const redisMod = await import('../infrastructure/redis.js');
  const pwMod = await import('../modules/auth/password.service.js');
  const cricketMod = await import('../modules/cricket/cricket.service.js');
  const eventsMod = await import('../modules/cricket/cricket.events.js');
  const simMod = await import('../modules/simulator/simulator.service.js');

  app = appMod.createApp();
  prisma = prismaMod.prisma;
  disconnectDatabase = prismaMod.disconnectDatabase;
  disconnectRedis = redisMod.disconnectRedis;
  hashPassword = pwMod.hashPassword;
  recordBall = cricketMod.recordBall;
  cricketEventBus = eventsMod.cricketEventBus;
  simulatorService = simMod.simulatorService;
  SimulatorServiceClass = simMod.SimulatorService;
});

beforeEach(async () => {
  await simulatorService.shutdownAll();
  cricketEventBus.removeAllListeners();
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
  await simulatorService.shutdownAll();
  cricketEventBus.removeAllListeners();
  await disconnectRedis();
  await disconnectDatabase();
});

async function seedCompactDemoMatch(maxOvers = 1) {
  const teamA = await prisma.team.create({
    data: { name: 'Alpha XI', shortName: 'ALP', country: 'India' },
  });
  const teamB = await prisma.team.create({
    data: { name: 'Beta XI', shortName: 'BET', country: 'Australia' },
  });

  const aPlayers = [];
  for (let i = 1; i <= 4; i++) {
    aPlayers.push(
      await prisma.player.create({
        data: {
          name: `Alpha ${i}`,
          teamId: teamA.id,
          role: i <= 2 ? PlayerRole.BATTER : PlayerRole.BOWLER,
          battingRating: 80,
          bowlingRating: 75,
          battingOrder: i,
        },
      }),
    );
  }
  const bPlayers = [];
  for (let i = 1; i <= 4; i++) {
    bPlayers.push(
      await prisma.player.create({
        data: {
          name: `Beta ${i}`,
          teamId: teamB.id,
          role: i <= 2 ? PlayerRole.BATTER : PlayerRole.BOWLER,
          battingRating: 78,
          bowlingRating: 78,
          battingOrder: i,
        },
      }),
    );
  }

  await prisma.match.create({
    data: {
      id: 'demo',
      title: 'Alpha XI vs Beta XI',
      teamAId: teamA.id,
      teamBId: teamB.id,
      venue: 'Test Ground',
      matchType: MatchType.T20,
      maxOvers,
      status: MatchStatus.LIVE,
      currentInnings: 1,
      activeCycleNumber: 1,
      lastBallSeq: 0,
      startedAt: new Date(),
    },
  });

  const cycle = await prisma.matchCycle.create({
    data: {
      matchId: 'demo',
      cycleNumber: 1,
      status: MatchCycleStatus.LIVE,
      currentInnings: 1,
    },
  });

  await prisma.innings.create({
    data: {
      matchId: 'demo',
      cycleId: cycle.id,
      inningsNumber: 1,
      battingTeamId: teamA.id,
      bowlingTeamId: teamB.id,
      strikerId: aPlayers[0]!.id,
      nonStrikerId: aPlayers[1]!.id,
      currentBowlerId: bPlayers[2]!.id,
      status: InningsStatus.IN_PROGRESS,
    },
  });

  return { teamA, teamB, aPlayers, bPlayers, cycle };
}

describe('Matches, Persistence & Simulator Integration', () => {
  it('allocates unique sequential seq under concurrent writes and keeps ball if event listener throws', async () => {
    const { aPlayers, bPlayers } = await seedCompactDemoMatch(20);

    const emittedSeqs: number[] = [];
    cricketEventBus.onBallCreated((evt) => {
      emittedSeqs.push(evt.seq);
      throw new Error('Simulated downstream listener failure');
    });

    await Promise.all([
      recordBall('demo', {
        batterId: aPlayers[0]!.id,
        nonStrikerId: aPlayers[1]!.id,
        bowlerId: bPlayers[2]!.id,
        batRuns: 0,
      }),
      recordBall('demo', {
        batterId: aPlayers[0]!.id,
        nonStrikerId: aPlayers[1]!.id,
        bowlerId: bPlayers[2]!.id,
        batRuns: 0,
      }),
      recordBall('demo', {
        batterId: aPlayers[0]!.id,
        nonStrikerId: aPlayers[1]!.id,
        bowlerId: bPlayers[2]!.id,
        batRuns: 0,
      }),
      recordBall('demo', {
        batterId: aPlayers[0]!.id,
        nonStrikerId: aPlayers[1]!.id,
        bowlerId: bPlayers[2]!.id,
        batRuns: 0,
      }),
    ]);

    const balls = await prisma.ball.findMany({
      where: { matchId: 'demo' },
      orderBy: { seq: 'asc' },
    });
    expect(balls.map((b) => b.seq)).toEqual([1, 2, 3, 4]);
    expect(emittedSeqs.sort((a, b) => a - b)).toEqual([1, 2, 3, 4]);
  });

  it('cycles through innings 1 -> break -> innings 2 -> completed -> new cycle without losing history', async () => {
    await seedCompactDemoMatch(1);

    let sawInningsBreak = false;
    let sawCompleted = false;
    let sawCycle2 = false;
    let prevSeq = 0;

    for (let i = 0; i < 40; i++) {
      const result = await simulatorService.step('demo');
      expect(result.seq).toBeGreaterThanOrEqual(prevSeq);
      prevSeq = result.seq;

      if (result.matchStatus === MatchStatus.INNINGS_BREAK) sawInningsBreak = true;
      if (result.matchStatus === MatchStatus.COMPLETED) sawCompleted = true;
      if (result.cycleNumber >= 2) {
        sawCycle2 = true;
        break;
      }
    }

    expect(sawInningsBreak).toBe(true);
    expect(sawCompleted).toBe(true);
    expect(sawCycle2).toBe(true);

    // Confirm historical cycle 1 balls remain intact and sequences never reset.
    const allBalls = await prisma.ball.findMany({
      where: { matchId: 'demo' },
      orderBy: { seq: 'asc' },
    });
    expect(allBalls.length).toBeGreaterThan(0);
    for (let i = 1; i < allBalls.length; i++) {
      expect(allBalls[i]!.seq).toBe(allBalls[i - 1]!.seq + 1);
    }

    const cycles = await prisma.matchCycle.findMany({ where: { matchId: 'demo' } });
    expect(cycles.length).toBe(2);
  });

  it('enforces single-instance DB lock and supports automatic delivery interval & restart resume', async () => {
    await seedCompactDemoMatch(5);

    const simA = new SimulatorServiceClass();
    const simB = new SimulatorServiceClass();

    const statusA = await simA.start('demo', { intervalMs: 250 });
    expect(statusA.running).toBe(true);
    expect(statusA.hasLock).toBe(true);

    const statusB = await simB.start('demo', { intervalMs: 250 });
    expect(statusB.running).toBe(false);
    expect(statusB.hasLock).toBe(false);

    await new Promise((r) => setTimeout(r, 900));
    await simA.stop('demo');

    const firstCount = await prisma.ball.count({ where: { matchId: 'demo' } });
    expect(firstCount).toBeGreaterThanOrEqual(2);

    // Simulate restart: new instance resumes from persisted state without erasing history.
    const simC = new SimulatorServiceClass();
    await simC.start('demo', { intervalMs: 250 });
    await new Promise((r) => setTimeout(r, 650));
    await simC.stop('demo');

    const secondCount = await prisma.ball.count({ where: { matchId: 'demo' } });
    expect(secondCount).toBeGreaterThan(firstCount);
  });

  it('serves match list, details, ball history with since filtering, and enforces admin-only simulate', async () => {
    await seedCompactDemoMatch(5);

    // Seed fan and admin users.
    const fanSignup = await request(app).post('/api/auth/signup').send({
      name: 'Fan Tester',
      email: 'fantest@example.com',
      password: 'Password123',
    });
    const fanToken: string = fanSignup.body.token;

    await prisma.user.create({
      data: {
        name: 'Admin Tester',
        email: 'admintest@example.com',
        passwordHash: await hashPassword('AdminPass123'),
        role: 'ADMIN',
        isActive: true,
        emailVerified: true,
      },
    });
    const adminLogin = await request(app).post('/api/auth/login').send({
      email: 'admintest@example.com',
      password: 'AdminPass123',
    });
    const adminToken: string = adminLogin.body.token;

    // Fan and unauthenticated users are blocked from simulation controls.
    expect(
      (await request(app).post('/api/matches/demo/simulate').send({ action: 'step' })).status,
    ).toBe(401);
    expect(
      (
        await request(app)
          .post('/api/matches/demo/simulate')
          .set('Authorization', `Bearer ${fanToken}`)
          .send({ action: 'step' })
      ).status,
    ).toBe(403);

    // Admin steps 3 balls.
    for (let i = 0; i < 3; i++) {
      const stepRes = await request(app)
        .post('/api/matches/demo/simulate')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ action: 'step' });
      expect(stepRes.status).toBe(200);
      expect(stepRes.body.seq).toBe(i + 1);
    }

    const listRes = await request(app).get('/api/matches');
    expect(listRes.status).toBe(200);
    expect(listRes.body.matches[0].id).toBe('demo');

    const detailRes = await request(app).get('/api/matches/demo');
    expect(detailRes.status).toBe(200);
    expect(detailRes.body.lastBallSeq).toBe(3);
    expect(detailRes.body.currentScorecard).not.toBeNull();

    const ballsSince1 = await request(app).get('/api/matches/demo/balls?since=1');
    expect(ballsSince1.status).toBe(200);
    expect(ballsSince1.body.balls.map((b: { seq: number }) => b.seq)).toEqual([2, 3]);

    const ballsSince3 = await request(app).get('/api/matches/demo/balls?since=3');
    expect(ballsSince3.status).toBe(200);
    expect(ballsSince3.body.balls).toEqual([]);
  });
});
