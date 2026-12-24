import type { NextFunction, Request, Response } from 'express';
import type { LeaderboardResponse } from '@krikbuzz/shared';
import { getGlobalLeaderboard, getMatchLeaderboard } from './leaderboard.service.js';

export const fetchMatchLeaderboard = async (
  req: Request<{ id: string }>,
  res: Response<LeaderboardResponse>,
  next: NextFunction,
): Promise<void> => {
  try {
    const result = await getMatchLeaderboard({
      matchId: req.params.id,
      cycleId: typeof req.query.cycleId === 'string' ? req.query.cycleId : undefined,
      limit: req.query.limit ? Number(req.query.limit) : 50,
      offset: req.query.offset ? Number(req.query.offset) : 0,
      currentUserId: req.user?.id ?? null,
    });
    res.status(200).json(result);
  } catch (error) {
    next(error);
  }
};

export const fetchGlobalLeaderboard = async (
  req: Request,
  res: Response<LeaderboardResponse>,
  next: NextFunction,
): Promise<void> => {
  try {
    const result = await getGlobalLeaderboard({
      limit: req.query.limit ? Number(req.query.limit) : 50,
      offset: req.query.offset ? Number(req.query.offset) : 0,
      currentUserId: req.user?.id ?? null,
    });
    res.status(200).json(result);
  } catch (error) {
    next(error);
  }
};
