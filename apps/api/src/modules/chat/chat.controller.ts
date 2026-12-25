import type { ModerationStatus } from '@prisma/client';
import type { NextFunction, Request, Response } from 'express';
import type {
  AdminModerationListResponse,
  ChatHistoryResponse,
  DeleteChatMessageResponse,
  SendChatMessageRequest,
  SendChatMessageResponse,
} from '@krikbuzz/shared';
import {
  deleteChatMessage,
  fetchAdminModerationMessages,
  fetchChatHistory,
  sendChatMessage,
} from './chat.service.js';

export const postChatMessage = async (
  req: Request<{ id: string }, SendChatMessageResponse, SendChatMessageRequest>,
  res: Response<SendChatMessageResponse>,
  next: NextFunction,
): Promise<void> => {
  try {
    if (!req.user) {
      res.status(401).end();
      return;
    }
    const result = await sendChatMessage({
      matchId: req.params.id,
      userId: req.user.id,
      text: req.body.text,
    });
    res.status(201).json(result);
  } catch (error) {
    next(error);
  }
};

export const getChatHistory = async (
  req: Request<{ id: string }>,
  res: Response<ChatHistoryResponse>,
  next: NextFunction,
): Promise<void> => {
  try {
    const result = await fetchChatHistory({
      matchId: req.params.id,
      cycleId: typeof req.query.cycleId === 'string' ? req.query.cycleId : undefined,
      limit: req.query.limit ? Number(req.query.limit) : 50,
      before: typeof req.query.before === 'string' ? req.query.before : undefined,
    });
    res.status(200).json(result);
  } catch (error) {
    next(error);
  }
};

export const removeOwnChatMessage = async (
  req: Request<{ id: string; messageId: string }>,
  res: Response<DeleteChatMessageResponse>,
  next: NextFunction,
): Promise<void> => {
  try {
    if (!req.user) {
      res.status(401).end();
      return;
    }
    const result = await deleteChatMessage({
      matchId: req.params.id,
      messageId: req.params.messageId,
      actorUserId: req.user.id,
      isAdmin: req.user.role === 'ADMIN',
    });
    res.status(200).json(result);
  } catch (error) {
    next(error);
  }
};

export const adminListChatMessages = async (
  req: Request,
  res: Response<AdminModerationListResponse>,
  next: NextFunction,
): Promise<void> => {
  try {
    const result = await fetchAdminModerationMessages({
      matchId: typeof req.query.matchId === 'string' ? req.query.matchId : undefined,
      status:
        typeof req.query.status === 'string' ? (req.query.status as ModerationStatus) : undefined,
      limit: req.query.limit ? Number(req.query.limit) : 50,
      offset: req.query.offset ? Number(req.query.offset) : 0,
    });
    res.status(200).json(result);
  } catch (error) {
    next(error);
  }
};

export const adminRemoveChatMessage = async (
  req: Request<{ messageId: string }>,
  res: Response<DeleteChatMessageResponse>,
  next: NextFunction,
): Promise<void> => {
  try {
    if (!req.user) {
      res.status(401).end();
      return;
    }
    const result = await deleteChatMessage({
      messageId: req.params.messageId,
      actorUserId: req.user.id,
      isAdmin: true,
    });
    res.status(200).json(result);
  } catch (error) {
    next(error);
  }
};
