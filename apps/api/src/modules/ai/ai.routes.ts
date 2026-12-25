import { Router, type Router as ExpressRouter } from 'express';
import { askMatchRequestSchema, commentaryQuerySchema } from '@krikbuzz/shared';
import { z } from 'zod';
import { authenticateUser } from '../../middleware/authenticate.js';
import { validateRequest } from '../../middleware/validate.js';
import {
  askMatchHandler,
  getBallCommentaryHandler,
  getInningsSummaryHandler,
  getMatchCommentaryHandler,
} from './ai.controller.js';
import { askMatchRateLimiter } from './ask-match/ask-match.rate-limit.js';

const matchIdParamSchema = z.object({
  id: z.string().trim().min(1).max(64),
});

const ballIdParamSchema = z.object({
  id: z.string().trim().min(1).max(64),
  ballId: z.string().uuid(),
});

const inningsSummaryParamSchema = z.object({
  id: z.string().trim().min(1).max(64),
  inningsNumber: z.coerce.number().int().min(1).max(2),
});

export const matchAiRouter: ExpressRouter = Router({ mergeParams: true });

matchAiRouter.get(
  '/commentary',
  validateRequest(matchIdParamSchema, 'params'),
  validateRequest(commentaryQuerySchema, 'query'),
  getMatchCommentaryHandler,
);

matchAiRouter.get(
  '/balls/:ballId/commentary',
  validateRequest(ballIdParamSchema, 'params'),
  getBallCommentaryHandler,
);

matchAiRouter.post(
  '/ask',
  authenticateUser,
  validateRequest(matchIdParamSchema, 'params'),
  validateRequest(askMatchRequestSchema, 'body'),
  askMatchRateLimiter,
  askMatchHandler,
);

matchAiRouter.get(
  '/innings/:inningsNumber/summary',
  validateRequest(inningsSummaryParamSchema, 'params'),
  getInningsSummaryHandler,
);
