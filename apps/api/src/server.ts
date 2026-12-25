import http from 'node:http';
import { createApp } from './app.js';
import { env } from './config/env.js';
import { logger } from './config/logger.js';
import { connectDatabase, disconnectDatabase } from './infrastructure/prisma.js';
import { connectRedis, disconnectRedis } from './infrastructure/redis.js';
import { commentaryWorker } from './modules/ai/commentary/commentary.worker.js';
import { simulatorService } from './modules/simulator/simulator.service.js';
import { webSocketGateway } from './realtime/websocket.server.js';

const startServer = async (): Promise<void> => {
  const app = createApp();
  const server = http.createServer(app);

  // Connect infrastructure dependencies before accepting traffic.
  let dbReady = false;
  try {
    await connectDatabase();
    dbReady = true;
  } catch (error) {
    logger.error(
      { err: error instanceof Error ? error.message : error },
      'Failed to connect to PostgreSQL during startup',
    );
    if (env.NODE_ENV === 'production') {
      throw error;
    }
  }

  try {
    await connectRedis();
  } catch (error) {
    logger.error(
      { err: error instanceof Error ? error.message : error },
      'Failed to connect to Redis during startup',
    );
    if (env.NODE_ENV === 'production') {
      throw error;
    }
  }

  // Attach WebSocket real-time gateway + Redis Pub/Sub fanout before starting simulator.
  try {
    await webSocketGateway.attach(server);
  } catch (error) {
    logger.error(
      { err: error instanceof Error ? error.message : error },
      'Failed to attach WebSocket gateway during startup',
    );
    if (env.NODE_ENV === 'production') {
      throw error;
    }
  }

  await new Promise<void>((resolve) => {
    server.listen(env.PORT, () => {
      logger.info({ port: env.PORT, env: env.NODE_ENV }, 'Krikbuzz Live API listening');
      resolve();
    });
  });

  if (dbReady) {
    try {
      commentaryWorker.start();
    } catch (error) {
      logger.error(
        { err: error instanceof Error ? error.message : error },
        'Failed to start AI commentary worker during startup',
      );
    }
    try {
      await simulatorService.startDemoIfEnabled();
    } catch (error) {
      logger.error(
        { err: error instanceof Error ? error.message : error },
        'Failed to start live demo simulator during startup',
      );
    }
  }

  let shuttingDown = false;

  const shutdown = async (signal: string): Promise<void> => {
    if (shuttingDown) {
      return;
    }
    shuttingDown = true;

    logger.info({ signal }, 'Graceful shutdown initiated');

    const forceTimer = setTimeout(() => {
      logger.error('Graceful shutdown timed out; forcing exit');
      process.exit(1);
    }, 10_000);
    forceTimer.unref();

    try {
      await simulatorService.shutdownAll();
      await commentaryWorker.stop();
      await webSocketGateway.close();
      await new Promise<void>((resolve, reject) => {
        server.close((error) => (error ? reject(error) : resolve()));
      });
      await Promise.allSettled([disconnectRedis(), disconnectDatabase()]);
      logger.info('Graceful shutdown completed');
      process.exit(0);
    } catch (error) {
      logger.error({ err: error }, 'Error during graceful shutdown');
      process.exit(1);
    }
  };

  process.on('SIGINT', () => {
    void shutdown('SIGINT');
  });
  process.on('SIGTERM', () => {
    void shutdown('SIGTERM');
  });
};

startServer().catch((error: unknown) => {
  logger.fatal({ err: error }, 'API failed to start');
  process.exit(1);
});
