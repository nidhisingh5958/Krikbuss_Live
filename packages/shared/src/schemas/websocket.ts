import { z } from 'zod';

export const wsClientMessageSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('ping') }),
  z.object({
    type: z.literal('match.subscribe'),
    matchId: z.string().min(1),
    lastSequence: z.number().int().nonnegative().optional(),
  }),
  z.object({
    type: z.literal('match.unsubscribe'),
    matchId: z.string().min(1),
  }),
]);

export const wsEventEnvelopeSchema = z.object({
  eventId: z.string().min(1),
  type: z.string().min(1),
  version: z.literal(1),
  matchId: z.string().min(1).nullable(),
  sequence: z.number().int().nonnegative(),
  timestamp: z.string().datetime(),
  source: z.enum(['api', 'simulator', 'ai-worker', 'system']),
  payload: z.unknown(),
});
