import {
  adminModerationQuerySchema,
  chatHistoryQuerySchema,
  sendChatMessageSchema,
} from '@krikbuzz/shared';
import { z } from 'zod';
import { env } from '../../config/env.js';

export { adminModerationQuerySchema, chatHistoryQuerySchema, sendChatMessageSchema };

export const dynamicSendChatMessageSchema = z
  .object({
    text: z
      .string()
      .transform((value) => value.trim())
      .refine((value) => value.length >= 1, 'Message cannot be empty')
      .refine(
        (value) => value.length <= env.CHAT_MAX_MESSAGE_LENGTH,
        `Message must be ${env.CHAT_MAX_MESSAGE_LENGTH} characters or fewer`,
      ),
  })
  .strict();

export const matchIdParamSchema = z.object({
  id: z.string().trim().min(1).max(64),
});

export const chatMessageIdParamSchema = z.object({
  id: z.string().trim().min(1).max(64),
  messageId: z.string().uuid('Invalid message ID'),
});

export const adminMessageIdParamSchema = z.object({
  messageId: z.string().uuid('Invalid message ID'),
});
