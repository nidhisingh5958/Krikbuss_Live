import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    fileParallelism: false,
    testTimeout: 15_000,
    hookTimeout: 15_000,
    env: {
      NODE_ENV: 'test',
      LOG_LEVEL: 'silent',
      SIMULATOR_ENABLED: 'false',
      DATABASE_URL:
        process.env.TEST_DATABASE_URL ??
        'postgresql://krikbuzz:change_me_local_postgres_password@localhost:5432/krikbuzz_test?schema=public',
      REDIS_URL: process.env.TEST_REDIS_URL ?? 'redis://localhost:6380',
      JWT_SECRET: 'test-jwt-secret-value-at-least-32-chars-long',
      JWT_EXPIRES_IN: '1h',
      WEB_URL: 'http://localhost:3000',
    },
  },
});
