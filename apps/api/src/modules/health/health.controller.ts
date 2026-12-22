import type { NextFunction, Request, Response } from 'express';
import type { HealthResponse } from '@krikbuzz/shared';
import { logger } from '../../config/logger.js';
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
