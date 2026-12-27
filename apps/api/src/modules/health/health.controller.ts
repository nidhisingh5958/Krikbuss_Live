import type { NextFunction, Request, Response } from 'express';
import type { HealthResponse, ReadinessResponse } from '@krikbuzz/shared';
import { logger } from '../../config/logger.js';
import { aiMetrics } from '../ai/ai.metrics.js';
import { simulatorService } from '../simulator/simulator.service.js';
import { webSocketGateway } from '../../realtime/websocket.server.js';
import { getInternalHealthReport } from './health.service.js';

export const getHealth = async (
  req: Request,
  res: Response<HealthResponse>,
  next: NextFunction,
): Promise<void> => {
  try {
    const report = await getInternalHealthReport();

    if (report.status === 'degraded') {
      logger.warn(
        { requestId: req.requestId, dependencies: report.dependencies },
        'Health check reported degraded dependencies',
      );
      res.status(503).json({ status: 'degraded' });
      return;
    }

    res.status(200).json({ status: 'ok' });
  } catch (error) {
    next(error);
  }
};

export const getReadiness = async (
  _req: Request,
  res: Response<ReadinessResponse>,
  next: NextFunction,
): Promise<void> => {
  try {
    const report = await getInternalHealthReport();
    const wsStatus = webSocketGateway.getStatus();
    const redisConnected = report.dependencies.redis.status === 'up' && wsStatus.redisConnected;
    const isOk = report.status === 'ok' && wsStatus.ready;

    const aiSnapshot = aiMetrics.snapshot();

    res.status(isOk ? 200 : 503).json({
      status: isOk ? 'ok' : 'degraded',
      realtime: {
        websocket: wsStatus.ready ? 'ready' : 'stopped',
        redis: redisConnected ? 'connected' : 'disconnected',
      },
      metrics: {
        activeConnections: wsStatus.metrics.activeConnections,
        eventsPublished: wsStatus.metrics.eventsPublished,
        eventsDelivered: wsStatus.metrics.eventsDelivered,
        replaysCompleted: wsStatus.metrics.replaysCompleted,
        slowClientDisconnects: wsStatus.metrics.slowClientDisconnects,
      },
      ai: {
        commentaryGenerated: aiSnapshot.commentaryGenerated,
        commentaryFailed: aiSnapshot.commentaryFailed,
        commentaryRetries: aiSnapshot.commentaryRetries,
        askRequests: aiSnapshot.askRequests,
        askErrors: aiSnapshot.askErrors,
        workerRunning: aiSnapshot.workerRunning,
      },
      simulator: simulatorService.getHealthMetrics('demo'),
    });
  } catch (error) {
    next(error);
  }
};
