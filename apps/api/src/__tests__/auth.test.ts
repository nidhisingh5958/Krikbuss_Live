import type { PrismaClient } from '@prisma/client';
import type { Express } from 'express';
import jwt from 'jsonwebtoken';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

// Configure isolated test environment before importing app/prisma/env.
const TEST_JWT_SECRET = 'test-jwt-secret-value-at-least-32-chars-long';
process.env.NODE_ENV = 'test';
process.env.LOG_LEVEL = 'silent';
process.env.JWT_SECRET = TEST_JWT_SECRET;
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
let hashPassword: (password: string) => Promise<string>;

beforeAll(async () => {
  const appModule = await import('../app.js');
  const prismaModule = await import('../infrastructure/prisma.js');
  const redisModule = await import('../infrastructure/redis.js');
  const passwordModule = await import('../modules/auth/password.service.js');

  app = appModule.createApp();
  prisma = prismaModule.prisma;
  disconnectDatabase = prismaModule.disconnectDatabase;
  disconnectRedis = redisModule.disconnectRedis;
  hashPassword = passwordModule.hashPassword;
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

describe('Authentication & Authorization API', () => {
  it('signs up a new fan user and never exposes passwordHash', async () => {
    const res = await request(app).post('/api/auth/signup').send({
      name: 'Nidhi Singh',
      email: '  NIDHI@Example.COM  ',
      password: 'SecurePass123',
    });

    expect(res.status).toBe(201);
    expect(typeof res.body.token).toBe('string');
    expect(res.body.user).toMatchObject({
      name: 'Nidhi Singh',
      email: 'nidhi@example.com',
      role: 'FAN',
    });
    expect(res.body.user.passwordHash).toBeUndefined();
    expect(res.headers['set-cookie']).toBeDefined();
  });

  it('rejects duplicate emails with HTTP 409', async () => {
    await request(app).post('/api/auth/signup').send({
      name: 'Nidhi Singh',
      email: 'nidhi@example.com',
      password: 'SecurePass123',
    });

    const dup = await request(app).post('/api/auth/signup').send({
      name: 'Duplicate',
      email: 'NIDHI@example.com',
      password: 'SecurePass123',
    });

    expect(dup.status).toBe(409);
    expect(dup.body.error.code).toBe('EMAIL_ALREADY_EXISTS');
  });

  it('rejects invalid email, weak password, and missing fields', async () => {
    const invalidEmail = await request(app).post('/api/auth/signup').send({
      name: 'User',
      email: 'not-an-email',
      password: 'SecurePass123',
    });
    expect(invalidEmail.status).toBe(400);
    expect(invalidEmail.body.error.code).toBe('VALIDATION_ERROR');

    const weakPassword = await request(app).post('/api/auth/signup').send({
      name: 'User',
      email: 'weak@example.com',
      password: 'short',
    });
    expect(weakPassword.status).toBe(400);

    const noDigits = await request(app).post('/api/auth/signup').send({
      name: 'User',
      email: 'nodigits@example.com',
      password: 'OnlyLettersPassword',
    });
    expect(noDigits.status).toBe(400);

    const missing = await request(app).post('/api/auth/signup').send({
      email: 'missing@example.com',
    });
    expect(missing.status).toBe(400);
  });

  it('prevents public signup from setting ADMIN role', async () => {
    const res = await request(app).post('/api/auth/signup').send({
      name: 'Attacker',
      email: 'attacker@example.com',
      password: 'SecurePass123',
      role: 'ADMIN',
    });

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');

    const dbUser = await prisma.user.findUnique({ where: { email: 'attacker@example.com' } });
    expect(dbUser).toBeNull();
  });

  it('logs in successfully, updates lastLoginAt, and supports GET /api/auth/me', async () => {
    const signupRes = await request(app).post('/api/auth/signup').send({
      name: 'Fan User',
      email: 'fan@example.com',
      password: 'SecurePass123',
    });
    expect(signupRes.status).toBe(201);

    const loginRes = await request(app).post('/api/auth/login').send({
      email: 'FAN@example.com',
      password: 'SecurePass123',
    });
    expect(loginRes.status).toBe(200);
    expect(loginRes.body.user.email).toBe('fan@example.com');
    expect(loginRes.body.user.role).toBe('FAN');

    const dbUser = await prisma.user.findUnique({ where: { email: 'fan@example.com' } });
    expect(dbUser?.lastLoginAt).not.toBeNull();

    const meRes = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${loginRes.body.token}`);
    expect(meRes.status).toBe(200);
    expect(meRes.body.user.id).toBe(signupRes.body.user.id);
    expect(meRes.body.user.passwordHash).toBeUndefined();
  });

  it('returns identical 401 message for invalid password and nonexistent email', async () => {
    await request(app).post('/api/auth/signup').send({
      name: 'Existing',
      email: 'existing@example.com',
      password: 'SecurePass123',
    });

    const wrongPw = await request(app).post('/api/auth/login').send({
      email: 'existing@example.com',
      password: 'WrongPassword1',
    });
    const missingEmail = await request(app).post('/api/auth/login').send({
      email: 'missing@example.com',
      password: 'WrongPassword1',
    });

    expect(wrongPw.status).toBe(401);
    expect(missingEmail.status).toBe(401);
    expect(wrongPw.body.error.code).toBe('INVALID_CREDENTIALS');
    expect(missingEmail.body.error.code).toBe('INVALID_CREDENTIALS');
    expect(wrongPw.body.error.message).toBe(missingEmail.body.error.message);
  });

  it('blocks inactive user login and revokes access immediately', async () => {
    const signupRes = await request(app).post('/api/auth/signup').send({
      name: 'Deactivated User',
      email: 'inactive@example.com',
      password: 'SecurePass123',
    });

    await prisma.user.update({
      where: { id: signupRes.body.user.id },
      data: { isActive: false },
    });

    const loginRes = await request(app).post('/api/auth/login').send({
      email: 'inactive@example.com',
      password: 'SecurePass123',
    });
    expect(loginRes.status).toBe(403);
    expect(loginRes.body.error.code).toBe('ACCOUNT_DISABLED');

    // Old JWT issued before deactivation must also be rejected.
    const meRes = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${signupRes.body.token}`);
    expect(meRes.status).toBe(401);
    expect(meRes.body.error.code).toBe('ACCOUNT_DISABLED');
  });

  it('rejects missing, malformed, expired, and invalid-signature JWTs', async () => {
    const missing = await request(app).get('/api/auth/me');
    expect(missing.status).toBe(401);

    const malformed = await request(app)
      .get('/api/auth/me')
      .set('Authorization', 'Bearer not-a-jwt');
    expect(malformed.status).toBe(401);

    const expired = jwt.sign(
      { sub: '00000000-0000-0000-0000-000000000001', role: 'FAN', jti: 'exp-1' },
      TEST_JWT_SECRET,
      {
        algorithm: 'HS256',
        expiresIn: -10,
      },
    );
    const expiredRes = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${expired}`);
    expect(expiredRes.status).toBe(401);

    const badSig = jwt.sign(
      { sub: '00000000-0000-0000-0000-000000000001', role: 'FAN', jti: 'bad-1' },
      'completely-different-secret-key-123456',
      { algorithm: 'HS256', expiresIn: '1h' },
    );
    const badSigRes = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${badSig}`);
    expect(badSigRes.status).toBe(401);
  });

  it('revokes token server-side on logout', async () => {
    const signupRes = await request(app).post('/api/auth/signup').send({
      name: 'Logout User',
      email: 'logout@example.com',
      password: 'SecurePass123',
    });

    const token: string = signupRes.body.token;
    const logoutRes = await request(app)
      .post('/api/auth/logout')
      .set('Authorization', `Bearer ${token}`);
    expect(logoutRes.status).toBe(200);

    const afterLogout = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${token}`);
    expect(afterLogout.status).toBe(401);
  });

  it('enforces admin authorization against live database role (handles demotion)', async () => {
    const fanRes = await request(app).post('/api/auth/signup').send({
      name: 'Fan Member',
      email: 'fanrole@example.com',
      password: 'SecurePass123',
    });

    // Fan cannot access admin route.
    const fanAdminRes = await request(app)
      .get('/api/auth/admin-check')
      .set('Authorization', `Bearer ${fanRes.body.token}`);
    expect(fanAdminRes.status).toBe(403);
    expect(fanAdminRes.body.error.code).toBe('FORBIDDEN');

    // Create trusted admin user.
    const adminPasswordHash = await hashPassword('AdminPass123');
    const admin = await prisma.user.create({
      data: {
        name: 'Admin User',
        email: 'admin@example.com',
        passwordHash: adminPasswordHash,
        role: 'ADMIN',
        isActive: true,
        emailVerified: true,
      },
    });

    const adminLogin = await request(app).post('/api/auth/login').send({
      email: 'admin@example.com',
      password: 'AdminPass123',
    });
    expect(adminLogin.status).toBe(200);

    const okAdmin = await request(app)
      .get('/api/auth/admin-check')
      .set('Authorization', `Bearer ${adminLogin.body.token}`);
    expect(okAdmin.status).toBe(200);
    expect(okAdmin.body).toEqual({ ok: true, role: 'ADMIN' });

    // Demote admin in DB; old ADMIN JWT must immediately lose access.
    await prisma.user.update({
      where: { id: admin.id },
      data: { role: 'FAN' },
    });

    const demotedRes = await request(app)
      .get('/api/auth/admin-check')
      .set('Authorization', `Bearer ${adminLogin.body.token}`);
    expect(demotedRes.status).toBe(403);
    expect(demotedRes.body.error.code).toBe('FORBIDDEN');
  });
});
