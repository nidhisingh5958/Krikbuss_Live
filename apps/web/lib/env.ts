import { z } from 'zod';

const publicEnvSchema = z.object({
  NEXT_PUBLIC_API_URL: z.string().url().default('http://localhost:4000'),
  NEXT_PUBLIC_WS_URL: z
    .string()
    .refine(
      (value) => value.startsWith('ws://') || value.startsWith('wss://'),
      'NEXT_PUBLIC_WS_URL must start with ws:// or wss://',
    )
    .default('ws://localhost:4000/ws'),
});

export const publicEnv = publicEnvSchema.parse({
  NEXT_PUBLIC_API_URL: process.env.NEXT_PUBLIC_API_URL,
  NEXT_PUBLIC_WS_URL: process.env.NEXT_PUBLIC_WS_URL,
});
