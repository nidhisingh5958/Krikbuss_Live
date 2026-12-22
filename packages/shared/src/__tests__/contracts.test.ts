import { describe, expect, it } from 'vitest';
import {
  healthResponseSchema,
  matchStatusSchema,
  predictionBucketSchema,
  userRoleSchema,
  wsClientMessageSchema,
  wsEventEnvelopeSchema,
} from '../index.js';

describe('@krikbuzz/shared contracts', () => {
  it('validates health response contract', () => {
    expect(healthResponseSchema.parse({ status: 'ok' })).toEqual({ status: 'ok' });
    expect(() => healthResponseSchema.parse({ status: 'invalid' })).toThrow();
  });

  it('validates core enum schemas', () => {
    expect(userRoleSchema.parse('FAN')).toBe('FAN');
    expect(matchStatusSchema.parse('LIVE')).toBe('LIVE');
    expect(predictionBucketSchema.parse('SIX')).toBe('SIX');
  });

  it('validates WebSocket client subscribe messages', () => {
    const parsed = wsClientMessageSchema.parse({
      type: 'match.subscribe',
      matchId: 'match-1',
      lastSequence: 12,
    });
    expect(parsed).toEqual({
      type: 'match.subscribe',
      matchId: 'match-1',
      lastSequence: 12,
    });
  });

  it('validates WebSocket event envelope', () => {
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
