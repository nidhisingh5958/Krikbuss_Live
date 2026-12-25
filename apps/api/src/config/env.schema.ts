import { z } from 'zod';

const optionalString = z
  .string()
  .optional()
  .transform((value) => {
    const trimmed = value?.trim();
    return trimmed && trimmed.length > 0 ? trimmed : undefined;
  });

const optionalEmail = z
  .string()
  .optional()
  .transform((value) => {
    const trimmed = value?.trim();
    return trimmed && trimmed.length > 0 ? trimmed : undefined;
  })
  .pipe(z.string().email().optional());

export const envSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    LOG_LEVEL: z
      .enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'])
      .default('info'),
    DATABASE_URL: z
      .string()
      .min(1, 'DATABASE_URL is required')
      .refine(
        (value) => value.startsWith('postgres://') || value.startsWith('postgresql://'),
        'DATABASE_URL must start with postgres:// or postgresql://',
      ),
    REDIS_URL: z
      .string()
      .min(1, 'REDIS_URL is required')
      .refine(
        (value) => value.startsWith('redis://') || value.startsWith('rediss://'),
        'REDIS_URL must start with redis:// or rediss://',
      ),
    JWT_SECRET: z.string().min(16, 'JWT_SECRET must be at least 16 characters'),
    JWT_EXPIRES_IN: z.string().min(1).default('7d'),
    PORT: z.coerce.number().int().min(1).max(65535).default(4000),
    WEB_URL: z.string().url('WEB_URL must be a valid URL'),
    GEMINI_API_KEY: optionalString,
    GROQ_API_KEY: optionalString,
    OPENROUTER_API_KEY: optionalString,
    AI_PROVIDER: z
      .string()
      .optional()
      .transform((value) => {
        const normalized = value?.trim().toLowerCase();
        return normalized && normalized.length > 0 ? normalized : 'gemini';
      })
      .pipe(z.enum(['gemini', 'groq', 'openrouter'])),
    ADMIN_EMAIL: optionalEmail,
    ADMIN_PASSWORD: optionalString,
    SIMULATOR_ENABLED: z
      .string()
      .optional()
      .transform((value) => {
        if (value === undefined || value.trim() === '') {
          return undefined;
        }
        return value.trim().toLowerCase() === 'true';
      }),
    SIMULATOR_INTERVAL_MS: z.coerce
      .number()
      .int()
      .min(250, 'SIMULATOR_INTERVAL_MS must be at least 250ms')
      .max(3000, 'SIMULATOR_INTERVAL_MS must be at most 3000ms')
      .default(2500),
    SIMULATOR_PROFILE: z
      .string()
      .optional()
      .transform((value) => {
        const normalized = value?.trim().toLowerCase();
        return normalized && normalized.length > 0 ? normalized : 'balanced';
      })
      .pipe(z.enum(['balanced', 'high_scoring', 'bowling_friendly'])),
    WS_HEARTBEAT_INTERVAL_MS: z.coerce
      .number()
      .int()
      .min(500, 'WS_HEARTBEAT_INTERVAL_MS must be at least 500ms')
      .max(120_000)
      .default(30_000),
    WS_CLIENT_TIMEOUT_MS: z.coerce
      .number()
      .int()
      .min(1_000, 'WS_CLIENT_TIMEOUT_MS must be at least 1000ms')
      .max(240_000)
      .default(60_000),
    WS_MAX_PAYLOAD_BYTES: z.coerce.number().int().min(1_024).max(1_048_576).default(65_536),
    WS_MAX_BUFFERED_BYTES: z.coerce.number().int().min(16_384).max(16_777_216).default(1_048_576),
    WS_MAX_CONNECTIONS_PER_IP: z.coerce.number().int().min(1).max(10_000).default(100),
    WS_MAX_CONNECTIONS_PER_USER: z.coerce.number().int().min(1).max(1_000).default(20),
    CHAT_MAX_MESSAGE_LENGTH: z.coerce.number().int().min(1).max(2_000).default(500),
    CHAT_RATE_LIMIT_MAX: z.coerce.number().int().min(1).max(100).default(5),
    CHAT_RATE_LIMIT_WINDOW_SECONDS: z.coerce.number().int().min(1).max(3_600).default(10),
    MODERATION_TIMEOUT_MS: z.coerce.number().int().min(500).max(30_000).default(5_000),
    MODERATION_MODEL: optionalString,
    AI_TIMEOUT_MS: z.coerce.number().int().min(500).max(60_000).default(8_000),
    AI_COMMENTARY_MODEL: optionalString,
    AI_ASK_MODEL: optionalString,
    AI_COMMENTARY_CONCURRENCY: z.coerce.number().int().min(1).max(20).default(2),
    AI_COMMENTARY_MAX_RETRIES: z.coerce.number().int().min(1).max(10).default(3),
    AI_WORKER_ENABLED: z
      .string()
      .optional()
      .transform((value) => {
        if (value === undefined || value.trim() === '') {
          return undefined;
        }
        return value.trim().toLowerCase() === 'true';
      }),
    ASK_RATE_LIMIT_MAX: z.coerce.number().int().min(1).max(100).default(10),
    ASK_RATE_LIMIT_WINDOW_SECONDS: z.coerce.number().int().min(1).max(3_600).default(60),
    ASK_MAX_QUESTION_LENGTH: z.coerce.number().int().min(10).max(1_000).default(300),
  })
  .superRefine((values, ctx) => {
    if (values.NODE_ENV === 'production' && values.JWT_SECRET.length < 32) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['JWT_SECRET'],
        message: 'JWT_SECRET must be at least 32 characters in production',
      });
    }
  });

export type Env = z.infer<typeof envSchema>;

export const parseEnv = (rawEnv: NodeJS.ProcessEnv): Env => {
  const result = envSchema.safeParse(rawEnv);

  if (!result.success) {
    const formatted = result.error.issues
      .map((issue) => `  - ${issue.path.join('.') || 'env'}: ${issue.message}`)
      .join('\n');
    throw new Error(`Invalid environment configuration:\n${formatted}`);
  }

  return result.data;
};
