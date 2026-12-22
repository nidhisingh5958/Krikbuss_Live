import { Router, type Router as ExpressRouter } from 'express';
import { authenticateUser, optionalAuthentication } from '../../middleware/authenticate.js';
import { validateRequest } from '../../middleware/validate.js';
import { userProfileUpdateSchema, uuidParamSchema } from '../auth/auth.schema.js';
import { getMyProfile, getUserById, patchMyProfile } from './users.controller.js';

export const usersRouter: ExpressRouter = Router();

usersRouter.get('/me', authenticateUser, getMyProfile);
usersRouter.patch(
  '/me',
  authenticateUser,
  validateRequest(userProfileUpdateSchema),
  patchMyProfile,
);
usersRouter.get(
  '/:id',
  optionalAuthentication,
  validateRequest(uuidParamSchema, 'params'),
  getUserById,
);
