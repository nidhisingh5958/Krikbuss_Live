import { Router, type Router as ExpressRouter } from 'express';
import { authenticateUser, optionalAuthentication } from '../../middleware/authenticate.js';
import { createRateLimiter } from '../../middleware/rateLimit.js';
import { validateRequest } from '../../middleware/validate.js';
import {
  createPrediction,
  getMatchPredictionStatus,
  getMyMatchPredictions,
} from './predictions.controller.js';
import {
  matchIdParamSchema,
  predictionHistoryQuerySchema,
  submitPredictionSchema,
} from './predictions.validation.js';

const predictionRateLimiter = createRateLimiter({
  scope: 'predictions:submit',
  windowSeconds: 60,
  maxRequests: 20,
});

export const matchPredictionsRouter: ExpressRouter = Router({ mergeParams: true });

matchPredictionsRouter.post(
  '/',
  authenticateUser,
  predictionRateLimiter,
  validateRequest(matchIdParamSchema, 'params'),
  validateRequest(submitPredictionSchema, 'body'),
  createPrediction,
);

matchPredictionsRouter.get(
  '/me',
  authenticateUser,
  validateRequest(matchIdParamSchema, 'params'),
  validateRequest(predictionHistoryQuerySchema, 'query'),
  getMyMatchPredictions,
);

matchPredictionsRouter.get(
  '/status',
  optionalAuthentication,
  validateRequest(matchIdParamSchema, 'params'),
  getMatchPredictionStatus,
);

// Returns authenticated user's own filtered prediction history (never exposes other users' private records).
matchPredictionsRouter.get(
  '/',
  authenticateUser,
  validateRequest(matchIdParamSchema, 'params'),
  validateRequest(predictionHistoryQuerySchema, 'query'),
  getMyMatchPredictions,
);
