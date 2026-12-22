import type { PrismaClient } from '@prisma/client';
import type { Express } from 'express';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

process.env.NODE_ENV = 'test';
process.env.LOG_LEVEL = 'silent';
process.env.JWT_SECRET = 'test-jwt-secret-value-at-least-32-chars-long';
process.env.JWT_EXPIRES_IN = '1h';
process.env.WEB_URL = 'http://localhost:3000';
process.env.DATABASE_URL =
  process.env.TEST_DATABASE_URL ??
  'postgresql://krikbuzz:change_me_local_postgres_password@localhost:5432/krikbuzz_test?schema=public';
process.env.REDIS_URL = process.env.TEST_REDIS_URL ?? 'redis://localhost:6380';

let app: Express;
let prisma: PrismaClient;
let disconnectRedis: () => Promise<void>;
let disconnectDatabase: () => Promise<void>;

beforeAll(async () => {
  const appModule = await import('../app.js');
  const prismaModule = await import('../infrastructure/prisma.js');
  const redisModule = await import('../infrastructure/redis.js');

  app = appModule.createApp();
  prisma = prismaModule.prisma;
  disconnectDatabase = prismaModule.disconnectDatabase;
  disconnectRedis = redisModule.disconnectRedis;
});

beforeEach(async () => {
  await prisma.commentary.deleteMany();
  await prisma.chatMessage.deleteMany();
  await prisma.prediction.deleteMany();
  await prisma.ball.deleteMany();
  await prisma.innings.deleteMany();
  await prisma.match.deleteMany();
  await prisma.player.deleteMany();
  await prisma.team.deleteMany();
  await prisma.user.deleteMany();
});

afterAll(async () => {
  await disconnectRedis();
  await disconnectDatabase();
});

describe('User Profile API', () => {
  it('retrieves and updates own profile (name and avatarUrl)', async () => {
    const signup = await request(app).post('/api/auth/signup').send({
      name: 'Original Name',
      email: 'profile@example.com',
      password: 'SecurePass123',
    });

    const token: string = signup.body.token;

    const getRes = await request(app).get('/api/users/me').set('Authorization', `Bearer ${token}`);
    expect(getRes.status).toBe(200);
    expect(getRes.body.user.email).toBe('profile@example.com');
    expect(getRes.body.user.passwordHash).toBeUndefined();

    const patchRes = await request(app)
      .patch('/api/users/me')
      .set('Authorization', `Bearer ${token}`)
      .send({
        name: 'Updated Name',
        avatarUrl: 'https://example.com/avatar.png',
      });
    expect(patchRes.status).toBe(200);
    expect(patchRes.body.user.name).toBe('Updated Name');
    expect(patchRes.body.user.avatarUrl).toBe('https://example.com/avatar.png');
    expect(patchRes.body.user.role).toBe('FAN');
  });

  it('rejects role, email, and password modification via PATCH /api/users/me', async () => {
    const signup = await request(app).post('/api/auth/signup').send({
      name: 'Safe User',
      email: 'safe@example.com',
      password: 'SecurePass123',
    });
    const token: string = signup.body.token;

    const roleAttempt = await request(app)
      .patch('/api/users/me')
      .set('Authorization', `Bearer ${token}`)
      .send({ role: 'ADMIN' });
    expect(roleAttempt.status).toBe(400);

    const emailAttempt = await request(app)
      .patch('/api/users/me')
      .set('Authorization', `Bearer ${token}`)
      .send({ email: 'new@example.com' });
    expect(emailAttempt.status).toBe(400);

    const passwordAttempt = await request(app)
      .patch('/api/users/me')
      .set('Authorization', `Bearer ${token}`)
      .send({ password: 'NewPassword123' });
    expect(passwordAttempt.status).toBe(400);
  });

  it('requires authentication for own profile endpoints', async () => {
    expect((await request(app).get('/api/users/me')).status).toBe(401);
    expect((await request(app).patch('/api/users/me').send({ name: 'X' })).status).toBe(401);
  });

  it('exposes only safe public fields on GET /api/users/:id', async () => {
    const signup = await request(app).post('/api/auth/signup').send({
      name: 'Public Fan',
      email: 'private-email@example.com',
      password: 'SecurePass123',
    });

    const userId: string = signup.body.user.id;
    const pubRes = await request(app).get(`/api/users/${userId}`);

    expect(pubRes.status).toBe(200);
    expect(pubRes.body.user).toMatchObject({
      id: userId,
      name: 'Public Fan',
      role: 'FAN',
    });
    expect(pubRes.body.user.email).toBeUndefined();
    expect(pubRes.body.user.passwordHash).toBeUndefined();
    expect(pubRes.body.user.isActive).toBeUndefined();
    expect(pubRes.body.user.emailVerified).toBeUndefined();
    expect(pubRes.body.user.lastLoginAt).toBeUndefined();
  });
});
