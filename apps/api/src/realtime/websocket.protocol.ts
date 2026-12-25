import { z } from 'zod';

export const wsQueryParamsSchema = z.object({
  matchId: z
    .string()
    .trim()
    .min(1, 'matchId query parameter is required')
    .max(64, 'Invalid matchId'),
  since: z
    .string()
    .optional()
    .transform((value) => {
      if (value === undefined || value.trim() === '') {
        return undefined;
      }
      return value.trim();
    })
    .refine(
      (value) => value === undefined || /^\d+$/.test(value),
      'since must be a non-negative integer',
    )
    .transform((value) => (value === undefined ? undefined : Number(value))),
  ticket: z.string().trim().min(1).max(128).optional(),
});

export const wsClientInboundSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('ping') }),
]);

export const redisBallBroadcastSchema = z.object({
  eventId: z.string().min(1),
  type: z.literal('ball'),
  matchId: z.string().min(1),
  cycleId: z.string().min(1),
  seq: z.number().int().positive(),
  ball: z.object({
    id: z.string().min(1),
    matchId: z.string().min(1),
    cycleId: z.string().nullable(),
    inningsId: z.string().min(1),
    inningsNumber: z.number().int().positive(),
    seq: z.number().int().positive(),
    overNumber: z.number().int().nonnegative(),
    ballNumber: z.number().int().nonnegative(),
    deliveryNumber: z.number().int().positive(),
    batter: z.object({ id: z.string(), name: z.string() }),
    nonStriker: z.object({ id: z.string(), name: z.string() }).nullable(),
    bowler: z.object({ id: z.string(), name: z.string() }),
    batRuns: z.number().int().nonnegative(),
    extraRuns: z.number().int().nonnegative(),
    totalRuns: z.number().int().nonnegative(),
    extraType: z.enum(['NONE', 'WIDE', 'NO_BALL', 'BYE', 'LEG_BYE', 'PENALTY']),
    isLegal: z.boolean(),
    isWicket: z.boolean(),
    wicketType: z
      .enum([
        'BOWLED',
        'CAUGHT',
        'LBW',
        'RUN_OUT',
        'STUMPED',
        'HIT_WICKET',
        'RETIRED_HURT',
        'RETIRED_OUT',
        'OBSTRUCTING_FIELD',
      ])
      .nullable(),
    dismissedPlayer: z.object({ id: z.string(), name: z.string() }).nullable(),
    fielder: z.object({ id: z.string(), name: z.string() }).nullable(),
    commentary: z.string().nullable(),
    createdAt: z.string(),
  }),
  scorecard: z.unknown().nullable(),
  publishedAt: z.string(),
});

export const redisPredictionLockedSchema = z.object({
  type: z.literal('prediction.locked'),
  eventId: z.string().min(1),
  matchId: z.string().min(1),
  cycleId: z.string().min(1),
  innings: z.number().int().positive(),
  over: z.number().int().positive(),
  serverTime: z.string(),
});

export const redisPredictionOverScoredSchema = z.object({
  type: z.literal('prediction.over_scored'),
  eventId: z.string().min(1),
  matchId: z.string().min(1),
  cycleId: z.string().min(1),
  innings: z.number().int().positive(),
  over: z.number().int().positive(),
  actualRuns: z.number().int().nonnegative(),
  actualBucket: z.enum(['0-5', '6-10', '11+']),
  serverTime: z.string(),
});

export const redisLeaderboardUpdatedSchema = z.object({
  type: z.literal('leaderboard.updated'),
  eventId: z.string().min(1),
  matchId: z.string().min(1),
  cycleId: z.string().min(1),
  updatedAt: z.string(),
});

export const redisChatMessageSchema = z.object({
  type: z.literal('chat.message'),
  eventId: z.string().min(1),
  matchId: z.string().min(1),
  cycleId: z.string().nullable(),
  message: z.object({
    id: z.string().min(1),
    matchId: z.string().min(1),
    cycleId: z.string().nullable(),
    text: z.string().min(1),
    user: z.object({
      id: z.string().min(1),
      name: z.string(),
      avatarUrl: z.string().nullable(),
      isVerified: z.boolean().optional(),
    }),
    createdAt: z.string(),
  }),
  serverTime: z.string(),
});

export const redisChatDeletedSchema = z.object({
  type: z.literal('chat.deleted'),
  eventId: z.string().min(1),
  matchId: z.string().min(1),
  cycleId: z.string().nullable(),
  messageId: z.string().min(1),
  serverTime: z.string(),
});

export const redisCommentaryGeneratedSchema = z.object({
  type: z.literal('commentary.generated'),
  eventId: z.string().min(1),
  matchId: z.string().min(1),
  cycleId: z.string().nullable(),
  ballId: z.string().min(1),
  ballSeq: z.number().int().positive(),
  commentary: z.object({
    id: z.string().min(1),
    content: z.string().min(1),
    provider: z.string().nullable().optional(),
    model: z.string().nullable().optional(),
    generatedAt: z.string().nullable().optional(),
  }),
  serverTime: z.string(),
});

export const redisMatchEventSchema = z.union([
  redisBallBroadcastSchema,
  redisPredictionLockedSchema,
  redisPredictionOverScoredSchema,
  redisLeaderboardUpdatedSchema,
  redisChatMessageSchema,
  redisChatDeletedSchema,
  redisCommentaryGeneratedSchema,
]);
