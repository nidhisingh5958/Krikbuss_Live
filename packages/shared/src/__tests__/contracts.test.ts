import { describe, expect, it } from 'vitest';
import {
  healthResponseSchema,
  loginSchema,
  matchStatusSchema,
  predictionBucketSchema,
  signupSchema,
  userProfileUpdateSchema,
  userRoleSchema,
  wsClientMessageSchema,
  wsEventEnvelopeSchema,
} from '../index.js';

describe('@krikbuzz/shared contracts', () => {
  it('validates health response contract', () => {
    expect(healthResponseSchema.parse({ status: 'ok' })).toEqual({ status: 'ok' });
    expect(() => healthResponseSchema.parse({ status: 'invalid' })).toThrow();
  });

  it('validates core enum schemas aligned with Part 2 schema', () => {
    expect(userRoleSchema.parse('FAN')).toBe('FAN');
    expect(userRoleSchema.parse('ADMIN')).toBe('ADMIN');
    expect(() => userRoleSchema.parse('SUPERUSER')).toThrow();
    expect(matchStatusSchema.parse('UPCOMING')).toBe('UPCOMING');
    expect(predictionBucketSchema.parse('ZERO_TO_FIVE')).toBe('ZERO_TO_FIVE');
  });

  it('normalizes email and rejects extra privileged fields on signup', () => {
    const parsed = signupSchema.parse({
      name: '  Nidhi Singh  ',
      email: '  NIDHI@Example.COM ',
      password: 'SecurePass123',
    });
    expect(parsed.name).toBe('Nidhi Singh');
    expect(parsed.email).toBe('nidhi@example.com');

    expect(() =>
      signupSchema.parse({
        name: 'Attacker',
        email: 'a@example.com',
        password: 'SecurePass123',
        role: 'ADMIN',
      }),
    ).toThrow();
  });

  it('validates login and profile update schemas strictly', () => {
    expect(loginSchema.parse({ email: 'A@B.COM', password: 'x' }).email).toBe('a@b.com');
    expect(() => userProfileUpdateSchema.parse({})).toThrow();
    expect(() => userProfileUpdateSchema.parse({ role: 'ADMIN' })).toThrow();
    expect(userProfileUpdateSchema.parse({ name: 'Updated Name' })).toEqual({
      name: 'Updated Name',
    });
  });

  it('validates WebSocket client subscribe messages and event envelopes', () => {
    const parsed = wsClientMessageSchema.parse({
      type: 'match.subscribe',
      matchId: 'demo',
      lastSequence: 12,
    });
    expect(parsed).toEqual({
      type: 'match.subscribe',
      matchId: 'demo',
      lastSequence: 12,
    });

    const envelope = {
      eventId: 'evt-1',
      type: 'system.connected',
      version: 1 as const,
      matchId: null,
      sequence: 0,
      timestamp: new Date().toISOString(),
      source: 'system' as const,
      payload: { connectionId: 'conn-1' },
    };
    expect(wsEventEnvelopeSchema.parse(envelope)).toEqual(envelope);
  });
});
