import { describe, expect, it } from 'vitest';
import { parseEnv } from '../config/env.schema.js';

const baseEnv: NodeJS.ProcessEnv = {
  NODE_ENV: 'test',
  DATABASE_URL: 'postgresql://user:pass@localhost:5432/krikbuzz',
  REDIS_URL: 'redis://localhost:6379',
  JWT_SECRET: 'a-very-long-test-secret-value-1234',
  WEB_URL: 'http://localhost:3000',
};

describe('API environment validation', () => {
  it('accepts valid configuration without AI API keys', () => {
    const parsed = parseEnv(baseEnv);
    expect(parsed.PORT).toBe(4000);
    expect(parsed.AI_PROVIDER).toBe('gemini');
    expect(parsed.GEMINI_API_KEY).toBeUndefined();
    expect(parsed.GROQ_API_KEY).toBeUndefined();
    expect(parsed.OPENROUTER_API_KEY).toBeUndefined();
  });

  it('normalizes empty AI keys to undefined', () => {
    const parsed = parseEnv({
      ...baseEnv,
      GEMINI_API_KEY: '   ',
      GROQ_API_KEY: '',
    });
    expect(parsed.GEMINI_API_KEY).toBeUndefined();
    expect(parsed.GROQ_API_KEY).toBeUndefined();
  });

  it('fails fast when mandatory variables are missing', () => {
    expect(() => parseEnv({ NODE_ENV: 'test' })).toThrow(/Invalid environment configuration/);
  });

  it('enforces longer JWT_SECRET in production', () => {
    expect(() =>
      parseEnv({
        ...baseEnv,
        NODE_ENV: 'production',
        JWT_SECRET: 'short-secret-12345',
      }),
    ).toThrow(/JWT_SECRET/);
  });
});
