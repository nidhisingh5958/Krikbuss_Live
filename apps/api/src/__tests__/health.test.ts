import type { Express } from 'express';
import request from 'supertest';
import { beforeAll, describe, expect, it, vi } from 'vitest';

const mockCheckDatabaseHealth = vi.fn();
const mockCheckRedisHealth = vi.fn();

vi.mock('../infrastructure/prisma.js', () => ({
  checkDatabaseHealth: () => mockCheckDatabaseHealth(),
}));

vi.mock('../infrastructure/redis.js', () => ({
  checkRedisHealth: () => mockCheckRedisHealth(),
}));

let createApp: () => Express;

beforeAll(async () => {
  process.env.NODE_ENV = 'test';
  process.env.LOG_LEVEL = 'silent';
  process.env.DATABASE_URL = 'postgresql://user:pass@localhost:5432/krikbuzz';
  process.env.REDIS_URL = 'redis://localhost:6379';
  process.env.JWT_SECRET = 'a-very-long-test-secret-value-1234';
  process.env.WEB_URL = 'http://localhost:3000';
  ({ createApp } = await import('../app.js'));
});

describe('GET /api/health', () => {
  it('returns { status: "ok" } when dependencies are healthy', async () => {
    mockCheckDatabaseHealth.mockResolvedValue({ status: 'up', latencyMs: 2 });
    mockCheckRedisHealth.mockResolvedValue({ status: 'up', latencyMs: 1 });

    const res = await request(createApp()).get('/api/health');

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ status: 'ok' });
    expect(res.headers['x-request-id']).toBeDefined();
  });

  it('returns 503 degraded when a dependency is down', async () => {
    mockCheckDatabaseHealth.mockResolvedValue({ status: 'up', latencyMs: 2 });
    mockCheckRedisHealth.mockResolvedValue({ status: 'down', latencyMs: 5, message: 'offline' });

    const res = await request(createApp()).get('/api/health');

    expect(res.status).toBe(503);
    expect(res.body).toEqual({ status: 'degraded' });
  });

  it('returns structured 404 for unknown routes', async () => {
    const res = await request(createApp()).get('/api/does-not-exist');

    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe('NOT_FOUND');
  });
});
