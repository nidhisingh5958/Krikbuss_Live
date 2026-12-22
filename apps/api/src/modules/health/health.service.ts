import type { InternalHealthReport } from '@krikbuzz/shared';
import { checkDatabaseHealth } from '../../infrastructure/prisma.js';
import { checkRedisHealth } from '../../infrastructure/redis.js';

export const getInternalHealthReport = async (): Promise<InternalHealthReport> => {
  const [postgres, redis] = await Promise.all([checkDatabaseHealth(), checkRedisHealth()]);

  const status = postgres.status === 'up' && redis.status === 'up' ? 'ok' : 'degraded';

  return {
    status,
    uptimeSeconds: Math.floor(process.uptime()),
    timestamp: new Date().toISOString(),
    dependencies: {
      postgres,
      redis,
    },
  };
};
