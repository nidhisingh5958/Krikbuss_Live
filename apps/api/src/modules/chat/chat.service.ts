import type { ModerationStatus } from '@prisma/client';
import type {
  AdminModerationListResponse,
  ChatHistoryResponse,
  DeleteChatMessageResponse,
  SendChatMessageResponse,
} from '@krikbuzz/shared';
import { AppError } from '../../utils/AppError.js';
import { chatEventBus } from './chat.events.js';
import {
  createModeratedChatMessage,
  findMatchWithActiveCycle,
  getApprovedChatHistory,
  listModerationMessages,
  softDeleteChatMessage,
} from './chat.repository.js';
import { moderationService } from './moderation/moderation.service.js';

export async function sendChatMessage(params: {
  matchId: string;
  userId: string;
  text: string;
}): Promise<SendChatMessageResponse> {
  // 1. Validate match & active cycle.
  const { matchId, cycleId } = await findMatchWithActiveCycle(params.matchId);

  // 2. Run moderation pipeline BEFORE persisting as public or broadcasting.
  //    If provider fails or is unconfigured, throws 503 MODERATION_UNAVAILABLE (fail-closed!).
  const moderation = await moderationService.evaluate({
    text: params.text,
    context: {
      matchId,
      userId: params.userId,
    },
  });

  if (!moderation.allowed) {
    // Store audit record as REJECTED; never publish to WebSocket or public GET history.
    await createModeratedChatMessage({
      matchId,
      cycleId,
      userId: params.userId,
      text: params.text,
      approved: false,
      category: moderation.category,
      reason: moderation.reason,
      confidence: moderation.confidence,
      provider: moderation.provider,
    });

    throw new AppError(
      moderation.reason ?? 'Your message violates community guidelines and was not posted.',
      {
        statusCode: 422,
        code: 'MESSAGE_REJECTED',
        // Expose only safe category, never internal confidence or prompt details.
        details: moderation.category ? { category: moderation.category } : undefined,
      },
    );
  }

  // 3. Persist approved message first.
  const message = await createModeratedChatMessage({
    matchId,
    cycleId,
    userId: params.userId,
    text: params.text,
    approved: true,
    category: moderation.category,
    reason: moderation.reason,
    confidence: moderation.confidence,
    provider: moderation.provider,
  });

  // 4. Publish strictly AFTER database persistence.
  chatEventBus.emit({
    type: 'chat.message',
    matchId,
    cycleId,
    message,
  });

  return { success: true, message };
}

export async function fetchChatHistory(params: {
  matchId: string;
  cycleId?: string;
  limit: number;
  before?: string;
}): Promise<ChatHistoryResponse> {
  return getApprovedChatHistory(params);
}

export async function deleteChatMessage(params: {
  messageId: string;
  matchId?: string;
  actorUserId: string;
  isAdmin: boolean;
}): Promise<DeleteChatMessageResponse> {
  const deleted = await softDeleteChatMessage(params);

  chatEventBus.emit({
    type: 'chat.deleted',
    matchId: deleted.matchId,
    cycleId: deleted.cycleId,
    messageId: deleted.id,
  });

  return { success: true, messageId: deleted.id };
}

export async function fetchAdminModerationMessages(params: {
  matchId?: string;
  status?: ModerationStatus;
  limit: number;
  offset: number;
}): Promise<AdminModerationListResponse> {
  return listModerationMessages(params);
}
