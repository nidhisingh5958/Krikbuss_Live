import { Router, type Router as ExpressRouter } from 'express';
import { leaderboardQuerySchema } from '@krikbuzz/shared';
import { optionalAuthentication } from '../../middleware/authenticate.js';
import { validateRequest } from '../../middleware/validate.js';
import { matchIdParamSchema } from '../predictions/predictions.validation.js';
import { fetchGlobalLeaderboard, fetchMatchLeaderboard } from './leaderboard.controller.js';

export const globalLeaderboardRouter: ExpressRouter = Router();
globalLeaderboardRouter.get(
  '/',
  optionalAuthentication,
  validateRequest(leaderboardQuerySchema, 'query'),
  fetchGlobalLeaderboard,
);

export const matchLeaderboardRouter: ExpressRouter = Router({ mergeParams: true });
matchLeaderboardRouter.get(
  '/',
  optionalAuthentication,
  validateRequest(matchIdParamSchema, 'params'),
  validateRequest(leaderboardQuerySchema, 'query'),
  fetchMatchLeaderboard,
);
