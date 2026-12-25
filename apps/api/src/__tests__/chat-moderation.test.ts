import http, { type Server as HttpServer } from 'node:http';
import {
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
import { runDeterministicPreChecks } from '../modules/chat/moderation/moderation.rules.js';
import type { ModerationService } from '../modules/chat/moderation/moderation.service.js';
import {
  ModerationUnavailableError,
  type ModerationProvider,
} from '../modules/chat/moderation/moderation.types.js';
import type { Redis } from 'ioredis';
import type { WebSocketGateway } from '../realtime/websocket.server.js';

let app: Express;
let prisma: PrismaClient;
let disconnectDatabase: () => Promise<void>;
let disconnectRedis: () => Promise<void>;
let getRedisClient: () => Redis;
let moderationService: ModerationService;
let hashPassword: (pw: string) => Promise<string>;
let gateway: WebSocketGateway;
let server: HttpServer;
let port = 0;

beforeAll(async () => {
  const appMod = await import('../app.js');
  const prismaMod = await import('../infrastructure/prisma.js');
  const redisMod = await import('../infrastructure/redis.js');
  const modMod = await import('../modules/chat/moderation/moderation.service.js');
  const pwMod = await import('../modules/auth/password.service.js');
  const wsMod = await import('../realtime/websocket.server.js');

  app = appMod.createApp();
  prisma = prismaMod.prisma;
  disconnectDatabase = prismaMod.disconnectDatabase;
  disconnectRedis = redisMod.disconnectRedis;
  getRedisClient = redisMod.getRedisClient;
  moderationService = modMod.moderationService;
  hashPassword = pwMod.hashPassword;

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
  moderationService.setProviders(null);
  const redis = getRedisClient();
  if (redis.status === 'wait') await redis.connect();
  const keys = await redis.keys('ratelimit:chat:user:*');
  if (keys.length > 0) await redis.del(...keys);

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
  moderationService.setProviders(null);
  await gateway.close();
  await new Promise<void>((resolve) => server.close(() => resolve()));
  await disconnectRedis();
  await disconnectDatabase();
});

async function seedDemo() {
  const teamA = await prisma.team.create({
    data: { name: 'Mumbai', shortName: 'MUM', country: 'IN' },
  });
  const teamB = await prisma.team.create({
    data: { name: 'Sydney', shortName: 'SYD', country: 'AU' },
  });
  await prisma.match.create({
    data: {
      id: 'demo',
      title: 'Mumbai vs Sydney',
      teamAId: teamA.id,
      teamBId: teamB.id,
      venue: 'Wankhede',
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
      status: InningsStatus.IN_PROGRESS,
    },
  });
  return { cycle };
}

async function signup(email: string, name: string) {
  const res = await request(app).post('/api/auth/signup').send({
    name,
    email,
    password: 'Password123',
  });
  return { token: res.body.token as string, userId: res.body.user.id as string };
}

describe('Deterministic moderation pre-checks', () => {
  it('blocks obvious threats (including obfuscated) and spam while allowing cricket banter', () => {
    expect(runDeterministicPreChecks('What a brilliant six!')).toBeNull();
    expect(runDeterministicPreChecks('That was a terrible umpiring decision.')).toBeNull();
    expect(runDeterministicPreChecks('I w1ll k1ll you!')?.allowed).toBe(false);
    expect(runDeterministicPreChecks('aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa')?.allowed).toBe(false);
    expect(runDeterministicPreChecks('http://a.com http://b.com http://c.com')?.allowed).toBe(
      false,
    );
  });
});

describe('Fan Chat API, AI Moderation, Rate Limiting & WebSocket Events', () => {
  it('validates input, requires auth, enforces 5 messages / 10s rate limit, and fails closed (503) when provider unavailable', async () => {
    await seedDemo();
    const fan = await signup('chatfan@example.com', 'Alex');

    // Unauthenticated rejected
    expect((await request(app).post('/api/matches/demo/chat').send({ text: 'Hello' })).status).toBe(
      401,
    );

    // No AI provider configured -> MUST fail closed with 503 (never auto-approve!)
    const noProv = await request(app)
      .post('/api/matches/demo/chat')
      .set('Authorization', `Bearer ${fan.token}`)
      .send({ text: 'Great match!' });
    expect(noProv.status).toBe(503);
    expect(noProv.body.error.code).toBe('MODERATION_UNAVAILABLE');
    expect(await prisma.chatMessage.count()).toBe(0);

    // Inject provider that fails -> 503
    const failingProvider: ModerationProvider = {
      name: 'mock-fail',
      async moderate() {
        throw new ModerationUnavailableError('timeout');
      },
    };
    moderationService.setProviders([failingProvider]);
    const failRes = await request(app)
      .post('/api/matches/demo/chat')
      .set('Authorization', `Bearer ${fan.token}`)
      .send({ text: 'Great match!' });
    expect(failRes.status).toBe(503);

    // Inject approving provider
    moderationService.setProviders([
      {
        name: 'mock-allow',
        async moderate() {
          return { allowed: true, confidence: 0.99 };
        },
      },
    ]);

    // Empty / whitespace / oversized rejected with 400
    expect(
      (
        await request(app)
          .post('/api/matches/demo/chat')
          .set('Authorization', `Bearer ${fan.token}`)
          .send({ text: '    ' })
      ).status,
    ).toBe(400);
    expect(
      (
        await request(app)
          .post('/api/matches/demo/chat')
          .set('Authorization', `Bearer ${fan.token}`)
          .send({ text: 'x'.repeat(501) })
      ).status,
    ).toBe(400);

    // Missing match -> 404
    expect(
      (
        await request(app)
          .post('/api/matches/missing/chat')
          .set('Authorization', `Bearer ${fan.token}`)
          .send({ text: 'Hi' })
      ).status,
    ).toBe(404);

    // Rate limit: fresh user sends 5 allowed, 6th returns 429 with Retry-After header!
    const rateFan = await signup('ratelimit@example.com', 'Rate Fan');
    const statuses: number[] = [];
    for (let i = 0; i < 6; i++) {
      const res = await request(app)
        .post('/api/matches/demo/chat')
        .set('Authorization', `Bearer ${rateFan.token}`)
        .send({ text: `Cheer ${i + 1}!` });
      statuses.push(res.status);
      if (i === 5) {
        expect(res.headers['retry-after']).toBeDefined();
      }
    }
    expect(statuses).toEqual([201, 201, 201, 201, 201, 429]);
  });

  it('broadcasts approved messages, never broadcasts rejected messages, hides moderation metadata, and supports own/admin deletion', async () => {
    await seedDemo();
    const fan1 = await signup('alex@example.com', 'Alex');
    const fan2 = await signup('sam@example.com', 'Sam');

    await prisma.user.create({
      data: {
        name: 'Mod Admin',
        email: 'modadmin@example.com',
        passwordHash: await hashPassword('AdminPass123'),
        role: 'ADMIN',
        isActive: true,
        emailVerified: true,
      },
    });
    const adminLogin = await request(app).post('/api/auth/login').send({
      email: 'modadmin@example.com',
      password: 'AdminPass123',
    });
    const adminToken: string = adminLogin.body.token;

    // Mock moderation provider inspecting content
    moderationService.setProviders([
      {
        name: 'mock-mod',
        async moderate({ text }) {
          if (/idiot|hate/i.test(text)) {
            return {
              allowed: false,
              category: 'harassment',
              reason: 'Targeted abusive language',
              confidence: 0.96,
            };
          }
          return { allowed: true, confidence: 0.98 };
        },
      },
    ]);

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

    // Approved cricket banter -> 201 + WS broadcast + NO email/confidence leaked!
    const okRes = await request(app)
      .post('/api/matches/demo/chat')
      .set('Authorization', `Bearer ${fan1.token}`)
      .send({ text: 'What a fantastic six!' });
    expect(okRes.status).toBe(201);
    const msgId: string = okRes.body.message.id;
    expect(JSON.stringify(okRes.body)).not.toContain('alex@example.com');
    expect(JSON.stringify(okRes.body)).not.toContain('confidence');

    // Rejected harassment -> 422 + NOT in public GET + NOT broadcast!
    const badRes = await request(app)
      .post('/api/matches/demo/chat')
      .set('Authorization', `Bearer ${fan1.token}`)
      .send({ text: 'You are an idiot!' });
    expect(badRes.status).toBe(422);
    expect(badRes.body.error.code).toBe('MESSAGE_REJECTED');
    expect(JSON.stringify(badRes.body)).not.toContain('0.96');

    await new Promise((r) => setTimeout(r, 200));

    const wsChatMsgs = wsMessages.filter((m) => m.type === 'chat.message');
    expect(wsChatMsgs.length).toBe(1);
    expect(JSON.stringify(wsChatMsgs[0])).toContain('What a fantastic six!');
    expect(JSON.stringify(wsChatMsgs[0])).not.toContain('idiot');
    expect(JSON.stringify(wsChatMsgs[0])).not.toContain('moderation');

    // Public GET returns ONLY approved message
    const histRes = await request(app).get('/api/matches/demo/chat');
    expect(histRes.status).toBe(200);
    expect(histRes.body.messages.length).toBe(1);

    // Other user CANNOT delete Alex's message -> 403
    expect(
      (
        await request(app)
          .delete(`/api/matches/demo/chat/${msgId}`)
          .set('Authorization', `Bearer ${fan2.token}`)
      ).status,
    ).toBe(403);

    // Fan cannot access admin moderation log -> 403
    expect(
      (await request(app).get('/api/admin/chat').set('Authorization', `Bearer ${fan1.token}`))
        .status,
    ).toBe(403);

    // Admin CAN view moderation metadata including rejected message
    const adminLog = await request(app)
      .get('/api/admin/chat?status=REJECTED')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(adminLog.status).toBe(200);
    expect(adminLog.body.messages.length).toBe(1);
    expect(adminLog.body.messages[0].moderationCategory).toBe('harassment');

    // Owner soft-deletes own message -> chat.deleted WS event + hidden from GET history
    const delRes = await request(app)
      .delete(`/api/matches/demo/chat/${msgId}`)
      .set('Authorization', `Bearer ${fan1.token}`);
    expect(delRes.status).toBe(200);

    await new Promise((r) => setTimeout(r, 150));
    expect(wsMessages.some((m) => m.type === 'chat.deleted' && m.messageId === msgId)).toBe(true);

    const histAfter = await request(app).get('/api/matches/demo/chat');
    expect(histAfter.body.messages).toEqual([]);

    // Admin can delete any message via /api/admin/chat/:messageId
    const secondMsg = await request(app)
      .post('/api/matches/demo/chat')
      .set('Authorization', `Bearer ${fan2.token}`)
      .send({ text: 'Come on, let us win this!' });
    expect(secondMsg.status).toBe(201);
    const adminDel = await request(app)
      .delete(`/api/admin/chat/${secondMsg.body.message.id}`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(adminDel.status).toBe(200);

    ws.close();
  });
});
