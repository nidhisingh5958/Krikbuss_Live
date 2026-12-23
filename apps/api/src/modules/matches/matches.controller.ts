import type { NextFunction, Request, Response } from 'express';
import type {
  MatchBallsResponse,
  MatchDetail,
  MatchListResponse,
  SimulationAction,
  SimulationControlResponse,
} from '@krikbuzz/shared';
import { getMatchBalls, getMatchDetails, listMatches } from '../cricket/cricket.service.js';
import { simulatorService } from '../simulator/simulator.service.js';

export const getMatches = async (
  _req: Request,
  res: Response<MatchListResponse>,
  next: NextFunction,
): Promise<void> => {
  try {
    const result = await listMatches();
    res.status(200).json(result);
  } catch (error) {
    next(error);
  }
};

export const getMatchById = async (
  req: Request<{ id: string }>,
  res: Response<MatchDetail>,
  next: NextFunction,
): Promise<void> => {
  try {
    const running = simulatorService.isRunning(req.params.id);
    const detail = await getMatchDetails(req.params.id, running);
    res.status(200).json(detail);
  } catch (error) {
    next(error);
  }
};

export const getBalls = async (
  req: Request<{ id: string }>,
  res: Response<MatchBallsResponse>,
  next: NextFunction,
): Promise<void> => {
  try {
    const since = Number(req.query.since ?? 0);
    const limit = Number(req.query.limit ?? 200);
    const result = await getMatchBalls(req.params.id, since, limit);
    res.status(200).json(result);
  } catch (error) {
    next(error);
  }
};

export const controlSimulation = async (
  req: Request<{ id: string }, SimulationControlResponse, { action: SimulationAction }>,
  res: Response<SimulationControlResponse>,
  next: NextFunction,
): Promise<void> => {
  try {
    const matchId = req.params.id;
    const { action } = req.body;

    if (action === 'start') {
      const status = await simulatorService.start(matchId);
      const detail = await getMatchDetails(matchId, status.running);
      res.status(200).json({
        matchId,
        action,
        running: status.running,
        cycleId: detail.currentCycle?.id ?? null,
        cycleNumber: detail.activeCycleNumber,
        seq: detail.lastBallSeq,
        matchStatus: detail.status,
      });
      return;
    }

    if (action === 'stop') {
      const status = await simulatorService.stop(matchId);
      const detail = await getMatchDetails(matchId, status.running);
      res.status(200).json({
        matchId,
        action,
        running: status.running,
        cycleId: detail.currentCycle?.id ?? null,
        cycleNumber: detail.activeCycleNumber,
        seq: detail.lastBallSeq,
        matchStatus: detail.status,
      });
      return;
    }

    const stepResult = await simulatorService.step(matchId);
    res.status(200).json({
      matchId,
      action,
      running: simulatorService.isRunning(matchId),
      cycleId: stepResult.cycleId,
      cycleNumber: stepResult.cycleNumber,
      seq: stepResult.seq,
      matchStatus: stepResult.matchStatus,
      ball: stepResult.outcome?.ballHistory,
    });
  } catch (error) {
    next(error);
  }
};
