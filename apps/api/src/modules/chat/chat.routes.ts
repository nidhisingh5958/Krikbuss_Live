import { Router, type Router as ExpressRouter } from 'express';
import { authenticateUser, requireAdmin } from '../../middleware/authenticate.js';
import { validateRequest } from '../../middleware/validate.js';
import {
  adminListChatMessages,
  adminRemoveChatMessage,
  getChatHistory,
  postChatMessage,
  removeOwnChatMessage,
} from './chat.controller.js';
import { chatRateLimiter } from './chat.rate-limit.js';
import {
  adminMessageIdParamSchema,
  adminModerationQuerySchema,
  chatHistoryQuerySchema,
  chatMessageIdParamSchema,
  dynamicSendChatMessageSchema,
  matchIdParamSchema,
} from './chat.validation.js';

export const matchChatRouter: ExpressRouter = Router({ mergeParams: true });

matchChatRouter.post(
  '/',
  authenticateUser,
  validateRequest(matchIdParamSchema, 'params'),
  validateRequest(dynamicSendChatMessageSchema, 'body'),
  chatRateLimiter,
  postChatMessage,
);

matchChatRouter.get(
  '/',
  validateRequest(matchIdParamSchema, 'params'),
  validateRequest(chatHistoryQuerySchema, 'query'),
  getChatHistory,
);

matchChatRouter.delete(
  '/:messageId',
  authenticateUser,
  validateRequest(chatMessageIdParamSchema, 'params'),
  removeOwnChatMessage,
);

export const adminChatRouter: ExpressRouter = Router();

adminChatRouter.get(
  '/',
  authenticateUser,
  requireAdmin,
  validateRequest(adminModerationQuerySchema, 'query'),
  adminListChatMessages,
);

adminChatRouter.delete(
  '/:messageId',
  authenticateUser,
  requireAdmin,
  validateRequest(adminMessageIdParamSchema, 'params'),
  adminRemoveChatMessage,
);
