import http, { type Server as HttpServer } from 'node:http';
import {
  CommentaryStatus,
  InningsStatus,
  MatchCycleStatus,
  MatchStatus,
  MatchType,
  type PrismaClient,
} from '@prisma/client';
import type { WsServerMessage } from '@krikbuzz/shared';
import type { Express } from 'express';
import request from 'supertest';
import { WebSocket } from 'ws';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { AiProviderError, type AiProvider } from '../modules/ai/providers/ai-provider.interface.js';
import type { WebSocketGateway } from '../realtime/websocket.server.js';
import type { DeliveryInput } from '../modules/cricket/cricket.types.js';
import type { CommittedBallOutcome } from '../modules/cricket/cricket.repository.js';
import type { ProcessCommentaryResult } from '../modules/ai/commentary/commentary.service.js';

let app: Express;
let prisma: PrismaClient;
let disconnectDatabase: () => Promise<void>;
let disconnectRedis: () => Promise<void>;
let closeCommentaryQueue: () => Promise<void>;
let recordBall: (matchId: string, delivery: DeliveryInput) => Promise<CommittedBallOutcome>;
let processCommentaryJob: (
  ballId: string,
  options?: { providers?: AiProvider[]; attemptNumber?: number; maxRetries?: number },
) => Promise<ProcessCommentaryResult>;
let gateway: WebSocketGateway;
let server: HttpServer;
let port = 0;

beforeAll(async () => {
  const appMod = await import('../app.js');
  const prismaMod = await import('../infrastructure/prisma.js');
  const redisMod = await import('../infrastructure/redis.js');
  const queueMod = await import('../modules/ai/commentary/commentary.queue.js');
  const cricketMod = await import('../modules/cricket/cricket.service.js');
  const commentaryMod = await import('../modules/ai/commentary/commentary.service.js');
  const wsMod = await import('../realtime/websocket.server.js');

  app = appMod.createApp();
  prisma = prismaMod.prisma;
  disconnectDatabase = prismaMod.disconnectDatabase;
  disconnectRedis = redisMod.disconnectRedis;
  closeCommentaryQueue = queueMod.closeCommentaryQueue;
  recordBall = cricketMod.recordBall;
  processCommentaryJob = commentaryMod.processCommentaryJob;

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
  await prisma.commentary.deleteMany();
  await prisma.inningsSummary.deleteMany();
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
  await closeCommentaryQueue();
  await gateway.close();
  await new Promise<void>((resolve) => server.close(() => resolve()));
  await disconnectRedis();
  await disconnectDatabase();
});

async function seedMatch() {
  const teamA = await prisma.team.create({
    data: { name: 'Mumbai Mavericks', shortName: 'MUM', country: 'India' },
  });
  const teamB = await prisma.team.create({
    data: { name: 'Sydney Strikers', shortName: 'SYD', country: 'Australia' },
  });

  const batters = await Promise.all(
    ['Aarav Sharma', 'Rohan Verma', 'Kabir Mehta', 'Dev Patel', 'Vikram Rao'].map((name, i) =>
      prisma.player.create({
        data: { name, teamId: teamA.id, role: 'BATTER', battingOrder: i + 1 },
      }),
    ),
  );
  const bowlers = await Promise.all(
    ['Mitchell Reed', 'Liam Carter', 'Noah Scott'].map((name, i) =>
      prisma.player.create({
        data: { name, teamId: teamB.id, role: 'BOWLER', battingOrder: i + 1 },
      }),
    ),
  );

  await prisma.match.create({
    data: {
      id: 'demo',
      title: 'Mumbai Mavericks vs Sydney Strikers',
      teamAId: teamA.id,
      teamBId: teamB.id,
      venue: 'Wankhede Stadium',
      matchType: MatchType.T20,
      maxOvers: 20,
      status: MatchStatus.LIVE,
      currentInnings: 1,
      activeCycleNumber: 1,
      lastBallSeq: 0,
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

  const innings = await prisma.innings.create({
    data: {
      matchId: 'demo',
      cycleId: cycle.id,
      inningsNumber: 1,
      battingTeamId: teamA.id,
      bowlingTeamId: teamB.id,
      strikerId: batters[0]!.id,
      nonStrikerId: batters[1]!.id,
      currentBowlerId: bowlers[0]!.id,
      status: InningsStatus.IN_PROGRESS,
    },
  });

  return { teamA, teamB, batters, bowlers, cycle, innings };
}

function createMockProvider(text: string): AiProvider {
  return {
    name: 'mock-ai',
    model: 'mock-v1',
    async generateJson(input) {
      return {
        data: input.schema.parse({ commentary: text }),
        provider: 'mock-ai',
        model: 'mock-v1',
      };
    },
  };
}

describe('Part 7 — Asynchronous AI Commentary', () => {
  it('creates durable PENDING commentary jobs transactionally for dot, boundary, extra, and wicket deliveries without blocking scoring', async () => {
    const { batters, bowlers } = await seedMatch();

    const outcomes = [
      await recordBall('demo', {
        batterId: batters[0]!.id,
        nonStrikerId: batters[1]!.id,
        bowlerId: bowlers[0]!.id,
        batRuns: 0,
        extraRuns: 0,
        extraType: 'NONE',
        isWicket: false,
      }),
      await recordBall('demo', {
        batterId: batters[0]!.id,
        nonStrikerId: batters[1]!.id,
        bowlerId: bowlers[0]!.id,
        batRuns: 4,
        extraRuns: 0,
        extraType: 'NONE',
        isWicket: false,
      }),
      await recordBall('demo', {
        batterId: batters[0]!.id,
        nonStrikerId: batters[1]!.id,
        bowlerId: bowlers[0]!.id,
        batRuns: 0,
        extraRuns: 1,
        extraType: 'WIDE',
        isWicket: false,
      }),
      await recordBall('demo', {
        batterId: batters[0]!.id,
        nonStrikerId: batters[1]!.id,
        bowlerId: bowlers[0]!.id,
        batRuns: 0,
        extraRuns: 0,
        extraType: 'NONE',
        isWicket: true,
        wicketType: 'BOWLED',
        dismissedPlayerId: batters[0]!.id,
      }),
    ];

    expect(outcomes.map((o) => o.seq)).toEqual([1, 2, 3, 4]);

    const rows = await prisma.commentary.findMany({ orderBy: { ballSeq: 'asc' } });
    expect(rows).toHaveLength(4);
    for (const row of rows) {
      expect(row.status).toBe(CommentaryStatus.PENDING);
      expect(row.content).toBeNull();
    }
  });

  it('generates commentary idempotently and broadcasts commentary.generated over WS strictly after DB persistence', async () => {
    const { batters, bowlers } = await seedMatch();
    const outcome = await recordBall('demo', {
      batterId: batters[0]!.id,
      nonStrikerId: batters[1]!.id,
      bowlerId: bowlers[0]!.id,
      batRuns: 4,
      extraRuns: 0,
      extraType: 'NONE',
      isWicket: false,
    });

    const received: WsServerMessage[] = [];
    const ws = new WebSocket(`ws://127.0.0.1:${port}/ws?matchId=demo`);
    await new Promise<void>((resolve, reject) => {
      ws.on('open', () => resolve());
      ws.on('error', reject);
    });
    ws.on('message', (data) => {
      received.push(JSON.parse(data.toString('utf8')) as WsServerMessage);
    });

    // Wait for connected handshake.
    await new Promise((r) => setTimeout(r, 120));

    const provider = createMockProvider(
      'Crisp timing from Aarav Sharma sends that delivery racing away for four.',
    );

    const first = await processCommentaryJob(outcome.ball.id, { providers: [provider] });
    expect(first.status).toBe('generated');
    expect(first.commentary?.status).toBe('GENERATED');
    expect(first.commentary?.content).toContain('four');

    // Second invocation must be idempotent (skip regeneration).
    const second = await processCommentaryJob(outcome.ball.id, { providers: [provider] });
    expect(second.status).toBe('skipped');
    expect(second.commentary?.id).toBe(first.commentary?.id);

    // Wait for Redis Pub/Sub -> WS delivery.
    await new Promise((r) => setTimeout(r, 180));
    ws.close();

    const commentaryEvents = received.filter((m) => m.type === 'commentary.generated');
    expect(commentaryEvents).toHaveLength(1);
    const evt = commentaryEvents[0]!;
    if (evt.type === 'commentary.generated') {
      expect(evt.ballId).toBe(outcome.ball.id);
      expect(evt.ballSeq).toBe(1);
      expect(evt.commentary.content).toContain('Aarav Sharma');
    }

    // Ball sequence number on match must remain untouched by commentary generation.
    const match = await prisma.match.findUniqueOrThrow({ where: { id: 'demo' } });
    expect(match.lastBallSeq).toBe(1);
  });

  it('retries retryable failures with backoff counter and marks FAILED after max retries without leaking secrets', async () => {
    const { batters, bowlers } = await seedMatch();
    const outcome = await recordBall('demo', {
      batterId: batters[0]!.id,
      nonStrikerId: batters[1]!.id,
      bowlerId: bowlers[0]!.id,
      batRuns: 1,
      extraRuns: 0,
      extraType: 'NONE',
      isWicket: false,
    });

    const failingProvider: AiProvider = {
      name: 'failing-provider',
      model: 'v1',
      async generateJson() {
        throw new AiProviderError('upstream timeout key=super-secret-value', {
          provider: 'failing-provider',
          retryable: true,
        });
      },
    };

    // Attempt 1 & 2 throw (so BullMQ would retry with exponential backoff).
    await expect(
      processCommentaryJob(outcome.ball.id, {
        providers: [failingProvider],
        attemptNumber: 1,
        maxRetries: 3,
      }),
    ).rejects.toThrow();

    await expect(
      processCommentaryJob(outcome.ball.id, {
        providers: [failingProvider],
        attemptNumber: 2,
        maxRetries: 3,
      }),
    ).rejects.toThrow();

    // Attempt 3 marks FAILED cleanly.
    const final = await processCommentaryJob(outcome.ball.id, {
      providers: [failingProvider],
      attemptNumber: 3,
      maxRetries: 3,
    });
    expect(final.status).toBe('failed');
    expect(final.commentary?.status).toBe('FAILED');
    expect(final.commentary?.content).toBeNull();

    const row = await prisma.commentary.findUniqueOrThrow({ where: { ballId: outcome.ball.id } });
    expect(row.retryCount).toBe(3);
    expect(row.lastError).not.toContain('super-secret-value');
  });

  it('serves chronological commentary history and single-ball commentary via REST APIs', async () => {
    const { batters, bowlers, cycle } = await seedMatch();
    await recordBall('demo', {
      batterId: batters[0]!.id,
      nonStrikerId: batters[1]!.id,
      bowlerId: bowlers[0]!.id,
      batRuns: 0,
      extraRuns: 0,
      extraType: 'NONE',
      isWicket: false,
    });
    const b2 = await recordBall('demo', {
      batterId: batters[0]!.id,
      nonStrikerId: batters[1]!.id,
      bowlerId: bowlers[0]!.id,
      batRuns: 6,
      extraRuns: 0,
      extraType: 'NONE',
      isWicket: false,
    });

    await processCommentaryJob(b2.ball.id, {
      providers: [createMockProvider('Huge six launched into the stands!')],
    });

    const historyRes = await request(app)
      .get(`/api/matches/demo/commentary?cycleId=${cycle.id}&sinceSeq=0&limit=10`)
      .expect(200);

    expect(historyRes.body.commentaries).toHaveLength(2);
    expect(historyRes.body.commentaries[0].ballSeq).toBe(1);
    expect(historyRes.body.commentaries[0].status).toBe('PENDING');
    expect(historyRes.body.commentaries[1].ballSeq).toBe(2);
    expect(historyRes.body.commentaries[1].status).toBe('GENERATED');
    expect(historyRes.body.commentaries[1].content).toContain('six');

    // sinceSeq=1 returns only ball 2 (recovery path).
    const sinceRes = await request(app)
      .get('/api/matches/demo/commentary?sinceSeq=1&limit=10')
      .expect(200);
    expect(sinceRes.body.commentaries).toHaveLength(1);
    expect(sinceRes.body.commentaries[0].ballId).toBe(b2.ball.id);

    // Single ball commentary endpoint.
    const singleRes = await request(app)
      .get(`/api/matches/demo/balls/${b2.ball.id}/commentary`)
      .expect(200);
    expect(singleRes.body.commentary.status).toBe('GENERATED');

    // Unknown ball returns 404.
    await request(app)
      .get('/api/matches/demo/balls/00000000-0000-4000-8000-000000000000/commentary')
      .expect(404);
  });
});
