import { Router, type Router as ExpressRouter } from 'express';
import { ballsQuerySchema, simulateActionSchema } from '@krikbuzz/shared';
import { z } from 'zod';
import { authenticateUser, requireAdmin } from '../../middleware/authenticate.js';
import { validateRequest } from '../../middleware/validate.js';
import { matchAiRouter } from '../ai/ai.routes.js';
import { matchChatRouter } from '../chat/chat.routes.js';
import { matchLeaderboardRouter } from '../leaderboard/leaderboard.routes.js';
import { matchPredictionsRouter } from '../predictions/predictions.routes.js';
import { controlSimulation, getBalls, getMatchById, getMatches } from './matches.controller.js';

const matchIdParamSchema = z.object({
  id: z.string().trim().min(1).max(64),
});

export const matchesRouter: ExpressRouter = Router();

matchesRouter.get('/', getMatches);
matchesRouter.get('/:id', validateRequest(matchIdParamSchema, 'params'), getMatchById);
matchesRouter.get(
  '/:id/balls',
  validateRequest(matchIdParamSchema, 'params'),
  validateRequest(ballsQuerySchema, 'query'),
  getBalls,
);
matchesRouter.post(
  '/:id/simulate',
  authenticateUser,
  requireAdmin,
  validateRequest(matchIdParamSchema, 'params'),
  validateRequest(simulateActionSchema, 'body'),
  controlSimulation,
);

matchesRouter.use('/:id/predictions', matchPredictionsRouter);
matchesRouter.use('/:id/leaderboard', matchLeaderboardRouter);
matchesRouter.use('/:id/chat', matchChatRouter);
matchesRouter.use('/:id', matchAiRouter);
