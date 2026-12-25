import { z } from 'zod';

export const userRoleSchema = z.enum(['FAN', 'ADMIN']);

export const playerRoleSchema = z.enum(['BATTER', 'BOWLER', 'ALL_ROUNDER', 'WICKET_KEEPER']);

export const matchTypeSchema = z.enum(['T20', 'ODI', 'TEST']);

export const matchStatusSchema = z.enum([
  'UPCOMING',
  'SCHEDULED',
  'LIVE',
  'INNINGS_BREAK',
  'COMPLETED',
  'ABANDONED',
]);

export const matchCycleStatusSchema = z.enum([
  'SCHEDULED',
  'LIVE',
  'INNINGS_BREAK',
  'COMPLETED',
  'ABANDONED',
]);

export const inningsStatusSchema = z.enum(['NOT_STARTED', 'IN_PROGRESS', 'COMPLETED']);

export const ballExtraTypeSchema = z.enum(['NONE', 'WIDE', 'NO_BALL', 'BYE', 'LEG_BYE', 'PENALTY']);

export const wicketTypeSchema = z.enum([
  'BOWLED',
  'CAUGHT',
  'LBW',
  'RUN_OUT',
  'STUMPED',
  'HIT_WICKET',
  'RETIRED_HURT',
  'RETIRED_OUT',
  'OBSTRUCTING_FIELD',
]);

export const ballsQuerySchema = z.object({
  since: z.coerce.number().int().min(0).default(0),
  limit: z.coerce.number().int().min(1).max(500).default(200),
});

export const simulateActionSchema = z
  .object({
    action: z.enum(['step', 'start', 'stop']),
  })
  .strict();

export const predictionBucketSchema = z.enum(['ZERO_TO_FIVE', 'SIX_TO_TEN', 'ELEVEN_PLUS']);

export const predictionBucketLabelSchema = z.enum(['0-5', '6-10', '11+']);

export const predictionStatusSchema = z.enum(['PENDING', 'LOCKED', 'SCORED', 'CANCELLED']);

export const submitPredictionSchema = z
  .object({
    innings: z.number().int().min(1).max(2),
    over: z.number().int().min(1).max(50),
    bucket: predictionBucketLabelSchema,
  })
  .strict();

export const leaderboardQuerySchema = z.object({
  cycleId: z.string().uuid().optional(),
  period: z.enum(['all']).default('all'),
  limit: z.coerce.number().int().min(1).max(100).default(50),
  offset: z.coerce.number().int().min(0).default(0),
});

export const predictionHistoryQuerySchema = z.object({
  cycleId: z.string().uuid().optional(),
  innings: z.coerce.number().int().min(1).max(2).optional(),
  status: predictionStatusSchema.optional(),
  limit: z.coerce.number().int().min(1).max(100).default(25),
  offset: z.coerce.number().int().min(0).default(0),
});

export const moderationStatusSchema = z.enum(['PENDING', 'APPROVED', 'REJECTED', 'DELETED']);

export const moderationResultSchema = z.object({
  allowed: z.boolean(),
  category: z.string().max(80).optional(),
  reason: z.string().max(255).optional(),
  confidence: z.number().min(0).max(1).optional(),
});

export const sendChatMessageSchema = z
  .object({
    text: z
      .string()
      .transform((value) => value.trim())
      .refine((value) => value.length >= 1, 'Message cannot be empty')
      .refine((value) => value.length <= 500, 'Message must be 500 characters or fewer'),
  })
  .strict();

export const chatHistoryQuerySchema = z.object({
  cycleId: z.string().uuid().optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
  before: z.string().uuid().optional(),
});

export const adminModerationQuerySchema = z.object({
  matchId: z.string().trim().min(1).max(64).optional(),
  status: moderationStatusSchema.optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
  offset: z.coerce.number().int().min(0).default(0),
});

export const commentaryStatusSchema = z.enum(['PENDING', 'GENERATED', 'FAILED']);

export const commentaryQuerySchema = z.object({
  cycleId: z.string().uuid().optional(),
  sinceSeq: z.coerce.number().int().min(0).default(0),
  limit: z.coerce.number().int().min(1).max(200).default(50),
});

export const askMatchRequestSchema = z
  .object({
    question: z
      .string()
      .transform((value) => value.trim())
      .refine((value) => value.length >= 2, 'Question must be at least 2 characters')
      .refine((value) => value.length <= 500, 'Question must be 500 characters or fewer'),
    cycleId: z.string().uuid().optional(),
  })
  .strict();

export const aiCommentaryOutputSchema = z.object({
  commentary: z
    .string()
    .transform((value) => value.trim())
    .refine((value) => value.length >= 4 && value.length <= 500, 'Invalid commentary length'),
});

export const askMatchOutputSchema = z.object({
  answer: z
    .string()
    .transform((value) => value.trim())
    .refine((value) => value.length >= 2 && value.length <= 1500, 'Invalid answer length'),
});

export const emailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .min(1, 'Email is required')
  .max(254, 'Email must be 254 characters or fewer')
  .email('Please provide a valid email address');

export const passwordSchema = z
  .string()
  .min(8, 'Password must be at least 8 characters')
  .max(128, 'Password must be 128 characters or fewer')
  .regex(/[A-Za-z]/, 'Password must contain at least one letter')
  .regex(/\d/, 'Password must contain at least one number');

export const nameSchema = z
  .string()
  .trim()
  .min(2, 'Name must be at least 2 characters')
  .max(100, 'Name must be 100 characters or fewer');

export const avatarUrlSchema = z
  .string()
  .trim()
  .max(500, 'Avatar URL must be 500 characters or fewer')
  .url('Avatar URL must be a valid URL')
  .refine(
    (value) => value.startsWith('https://') || value.startsWith('http://'),
    'Avatar URL must use http or https',
  );

export const signupSchema = z
  .object({
    name: nameSchema,
    email: emailSchema,
    password: passwordSchema,
  })
  .strict();

export const loginSchema = z
  .object({
    email: emailSchema,
    password: z
      .string()
      .min(1, 'Password is required')
      .max(128, 'Password must be 128 characters or fewer'),
  })
  .strict();

export const userProfileUpdateSchema = z
  .object({
    name: nameSchema.optional(),
    avatarUrl: avatarUrlSchema.nullable().optional(),
  })
  .strict()
  .refine((data) => data.name !== undefined || data.avatarUrl !== undefined, {
    message: 'At least one profile field (name or avatarUrl) must be provided',
  });

export const chatMessageContentSchema = z
  .string()
  .trim()
  .min(1, 'Message cannot be empty')
  .max(500, 'Message must be 500 characters or fewer');

export const healthResponseSchema = z.object({
  status: z.enum(['ok', 'degraded']),
});
