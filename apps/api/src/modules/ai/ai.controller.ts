import type { NextFunction, Request, Response } from 'express';
import type {
  AskMatchResponse,
  BallCommentaryResponse,
  CommentaryListResponse,
  InningsSummaryDto,
} from '@krikbuzz/shared';
import { askMatchQuestion } from './ask-match/ask-match.service.js';
import { getBallCommentary, listMatchCommentaries } from './commentary/commentary.service.js';
import { getInningsSummary } from './summaries/innings-summary.service.js';

export const getMatchCommentaryHandler = async (
  req: Request<{ id: string }>,
  res: Response<CommentaryListResponse>,
  next: NextFunction,
): Promise<void> => {
  try {
    const cycleId = typeof req.query.cycleId === 'string' ? req.query.cycleId : undefined;
    const sinceSeq = Number(req.query.sinceSeq ?? 0);
    const limit = Number(req.query.limit ?? 50);

    const result = await listMatchCommentaries(req.params.id, {
      ...(cycleId ? { cycleId } : {}),
      sinceSeq: Number.isFinite(sinceSeq) ? sinceSeq : 0,
      limit: Number.isFinite(limit) ? limit : 50,
    });
    res.status(200).json(result);
  } catch (error) {
    next(error);
  }
};

export const getBallCommentaryHandler = async (
  req: Request<{ id: string; ballId: string }>,
  res: Response<BallCommentaryResponse>,
  next: NextFunction,
): Promise<void> => {
  try {
    const result = await getBallCommentary(req.params.id, req.params.ballId);
    res.status(200).json(result);
  } catch (error) {
    next(error);
  }
};

export const askMatchHandler = async (
  req: Request<{ id: string }, AskMatchResponse, { question: string; cycleId?: string }>,
  res: Response<AskMatchResponse>,
  next: NextFunction,
): Promise<void> => {
  try {
    const result = await askMatchQuestion({
      matchId: req.params.id,
      question: req.body.question,
      ...(req.body.cycleId ? { cycleId: req.body.cycleId } : {}),
    });
    res.status(200).json(result);
  } catch (error) {
    next(error);
  }
};

export const getInningsSummaryHandler = async (
  req: Request<{ id: string; inningsNumber: string }>,
  res: Response<{ summary: InningsSummaryDto | null }>,
  next: NextFunction,
): Promise<void> => {
  try {
    const inningsNumber = Number(req.params.inningsNumber);
    const cycleId = typeof req.query.cycleId === 'string' ? req.query.cycleId : undefined;
    const result = await getInningsSummary(req.params.id, inningsNumber, cycleId);
    res.status(200).json(result);
  } catch (error) {
    next(error);
  }
};
