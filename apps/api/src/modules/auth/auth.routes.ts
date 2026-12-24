import { Router, type Router as ExpressRouter } from 'express';
import { authenticateUser, requireAdmin } from '../../middleware/authenticate.js';
import { loginRateLimiter, signupRateLimiter } from '../../middleware/rateLimit.js';
import { validateRequest } from '../../middleware/validate.js';
import { adminCheck, createWsTicket, getMe, login, logout, signup } from './auth.controller.js';
import { loginSchema, signupSchema } from './auth.schema.js';

export const authRouter: ExpressRouter = Router();

authRouter.post('/signup', signupRateLimiter, validateRequest(signupSchema), signup);
authRouter.post('/login', loginRateLimiter, validateRequest(loginSchema), login);
authRouter.get('/me', authenticateUser, getMe);
authRouter.post('/logout', authenticateUser, logout);
authRouter.post('/ws-ticket', authenticateUser, createWsTicket);
authRouter.get('/admin-check', authenticateUser, requireAdmin, adminCheck);
