import fs from 'node:fs';
import path from 'node:path';
import dotenv from 'dotenv';
import { type Env, envSchema, parseEnv } from './env.schema.js';

export { envSchema, parseEnv };
export type { Env };

const loadDotEnv = (): void => {
  const candidates = [
    path.resolve(process.cwd(), '.env'),
    path.resolve(process.cwd(), '../../.env'),
  ];

  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) {
      dotenv.config({ path: candidate });
      return;
    }
  }
};

let cachedEnv: Env | null = null;

export const getEnv = (): Env => {
  if (!cachedEnv) {
    loadDotEnv();
    cachedEnv = parseEnv(process.env);
  }
  return cachedEnv;
};

export const env: Env = getEnv();
