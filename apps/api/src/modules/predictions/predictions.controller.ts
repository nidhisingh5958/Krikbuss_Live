import type { PredictionStatus } from '@prisma/client';
import type { NextFunction, Request, Response } from 'express';
import type {
  MyPredictionsResponse,
  PredictionStatusResponse,
  SubmitPredictionRequest,
  SubmitPredictionResponse,
} from '@krikbuzz/shared';
import {
  fetchMyMatchPredictions,
  fetchPredictionStatus,
  submitPrediction,
} from './predictions.service.js';

export const createPrediction = async (
  req: Request<{ id: string }, SubmitPredictionResponse, SubmitPredictionRequest>,
  res: Response<SubmitPredictionResponse>,
  next: NextFunction,
): Promise<void> => {
  try {
    if (!req.user) {
      res.status(401).end();
      return;
    }
    const result = await submitPrediction(req.user.id, req.params.id, req.body);
    res.status(201).json(result);
  } catch (error) {
    next(error);
  }
};

export const getMyMatchPredictions = async (
  req: Request<{ id: string }>,
  res: Response<MyPredictionsResponse>,
  next: NextFunction,
): Promise<void> => {
  try {
    if (!req.user) {
      res.status(401).end();
      return;
    }
    const result = await fetchMyMatchPredictions({
      userId: req.user.id,
      matchId: req.params.id,
      cycleId: typeof req.query.cycleId === 'string' ? req.query.cycleId : undefined,
      innings: req.query.innings ? Number(req.query.innings) : undefined,
      status:
        typeof req.query.status === 'string' ? (req.query.status as PredictionStatus) : undefined,
      limit: req.query.limit ? Number(req.query.limit) : 25,
      offset: req.query.offset ? Number(req.query.offset) : 0,
    });
    res.status(200).json(result);
  } catch (error) {
    next(error);
  }
};

export const getMatchPredictionStatus = async (
  req: Request<{ id: string }>,
  res: Response<PredictionStatusResponse>,
  next: NextFunction,
): Promise<void> => {
  try {
    const result = await fetchPredictionStatus(req.params.id, req.user?.id ?? null);
    res.status(200).json(result);
  } catch (error) {
    next(error);
  }
};
