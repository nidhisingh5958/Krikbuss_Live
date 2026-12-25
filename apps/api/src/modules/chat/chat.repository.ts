import { ModerationStatus, type Prisma } from '@prisma/client';
import type {
  AdminModerationListResponse,
  AdminModerationMessageDto,
  ChatHistoryResponse,
  ChatMessageDto,
} from '@krikbuzz/shared';
import { prisma } from '../../infrastructure/prisma.js';
import { AppError } from '../../utils/AppError.js';

function toPublicMessageDto(row: {
  id: string;
  matchId: string;
  cycleId: string | null;
  text: string;
  createdAt: Date;
  user: {
    id: string;
    name: string;
    avatarUrl: string | null;
    emailVerified: boolean;
  };
}): ChatMessageDto {
  return {
    id: row.id,
    matchId: row.matchId,
    cycleId: row.cycleId,
    text: row.text,
    user: {
      id: row.user.id,
      name: row.user.name,
      avatarUrl: row.user.avatarUrl,
      ...(row.user.emailVerified ? { isVerified: true } : {}),
    },
    createdAt: row.createdAt.toISOString(),
  };
}

function toAdminModerationDto(row: {
  id: string;
  matchId: string;
  cycleId: string | null;
  text: string;
  moderationStatus: ModerationStatus;
  moderationCategory: string | null;
  moderationReason: string | null;
  moderationConfidence: number | null;
  moderationProvider: string | null;
  moderatedAt: Date | null;
  deletedAt: Date | null;
  createdAt: Date;
  user: {
    id: string;
    name: string;
    avatarUrl: string | null;
  };
}): AdminModerationMessageDto {
  return {
    id: row.id,
    matchId: row.matchId,
    cycleId: row.cycleId,
    text: row.text,
    moderationStatus: row.moderationStatus,
    moderationCategory: row.moderationCategory,
    moderationReason: row.moderationReason,
    moderationConfidence: row.moderationConfidence,
    moderationProvider: row.moderationProvider,
    moderatedAt: row.moderatedAt ? row.moderatedAt.toISOString() : null,
    deletedAt: row.deletedAt ? row.deletedAt.toISOString() : null,
    createdAt: row.createdAt.toISOString(),
    user: row.user,
  };
}

export async function findMatchWithActiveCycle(matchId: string): Promise<{
  matchId: string;
  cycleId: string | null;
}> {
  const match = await prisma.match.findUnique({
    where: { id: matchId },
    select: { id: true, activeCycleNumber: true },
  });

  if (!match) {
    throw new AppError(`Match not found: ${matchId}`, {
      statusCode: 404,
      code: 'MATCH_NOT_FOUND',
    });
  }

  const cycle = await prisma.matchCycle.findUnique({
    where: {
      matchId_cycleNumber: {
        matchId: match.id,
        cycleNumber: match.activeCycleNumber,
      },
    },
    select: { id: true },
  });

  return { matchId: match.id, cycleId: cycle?.id ?? null };
}

export async function createModeratedChatMessage(params: {
  matchId: string;
  cycleId: string | null;
  userId: string;
  text: string;
  approved: boolean;
  category?: string;
  reason?: string;
  confidence?: number;
  provider?: string;
}): Promise<ChatMessageDto> {
  const row = await prisma.chatMessage.create({
    data: {
      matchId: params.matchId,
      cycleId: params.cycleId,
      userId: params.userId,
      text: params.text,
      moderationStatus: params.approved ? ModerationStatus.APPROVED : ModerationStatus.REJECTED,
      moderationCategory: params.category ?? null,
      moderationReason: params.reason ?? null,
      moderationConfidence: params.confidence ?? null,
      moderationProvider: params.provider ?? null,
      moderatedAt: new Date(),
    },
    include: {
      user: {
        select: { id: true, name: true, avatarUrl: true, emailVerified: true },
      },
    },
  });

  return toPublicMessageDto(row);
}

export async function getApprovedChatHistory(params: {
  matchId: string;
  cycleId?: string;
  limit: number;
  before?: string;
}): Promise<ChatHistoryResponse> {
  const matchExists = await prisma.match.findUnique({
    where: { id: params.matchId },
    select: { id: true },
  });

  if (!matchExists) {
    throw new AppError(`Match not found: ${params.matchId}`, {
      statusCode: 404,
      code: 'MATCH_NOT_FOUND',
    });
  }

  let beforeFilter: Prisma.ChatMessageWhereInput = {};
  if (params.before) {
    const anchor = await prisma.chatMessage.findFirst({
      where: { id: params.before, matchId: params.matchId },
      select: { createdAt: true, id: true },
    });
    if (anchor) {
      beforeFilter = {
        OR: [
          { createdAt: { lt: anchor.createdAt } },
          { createdAt: anchor.createdAt, id: { lt: anchor.id } },
        ],
      };
    }
  }

  const rows = await prisma.chatMessage.findMany({
    where: {
      matchId: params.matchId,
      ...(params.cycleId ? { cycleId: params.cycleId } : {}),
      moderationStatus: ModerationStatus.APPROVED,
      deletedAt: null,
      ...beforeFilter,
    },
    include: {
      user: {
        select: { id: true, name: true, avatarUrl: true, emailVerified: true },
      },
    },
    // Fetch newest first for pagination, then reverse to chronological display order.
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    take: params.limit + 1,
  });

  const hasMore = rows.length > params.limit;
  const pageRows = hasMore ? rows.slice(0, params.limit) : rows;
  const chronological = [...pageRows].reverse();

  return {
    matchId: params.matchId,
    messages: chronological.map(toPublicMessageDto),
    hasMore,
    oldestMessageId: chronological[0]?.id ?? null,
  };
}

export async function softDeleteChatMessage(params: {
  messageId: string;
  matchId?: string;
  actorUserId: string;
  isAdmin: boolean;
}): Promise<{ id: string; matchId: string; cycleId: string | null }> {
  const existing = await prisma.chatMessage.findUnique({
    where: { id: params.messageId },
    select: { id: true, matchId: true, cycleId: true, userId: true, moderationStatus: true },
  });

  if (!existing || (params.matchId && existing.matchId !== params.matchId)) {
    throw new AppError('Chat message not found', {
      statusCode: 404,
      code: 'MESSAGE_NOT_FOUND',
    });
  }

  if (!params.isAdmin && existing.userId !== params.actorUserId) {
    throw new AppError('You can only delete your own messages', {
      statusCode: 403,
      code: 'FORBIDDEN',
    });
  }

  if (existing.moderationStatus === ModerationStatus.DELETED) {
    return { id: existing.id, matchId: existing.matchId, cycleId: existing.cycleId };
  }

  await prisma.chatMessage.update({
    where: { id: existing.id },
    data: {
      moderationStatus: ModerationStatus.DELETED,
      deletedAt: new Date(),
      deletedByUserId: params.actorUserId,
    },
  });

  return { id: existing.id, matchId: existing.matchId, cycleId: existing.cycleId };
}

export async function listModerationMessages(params: {
  matchId?: string;
  status?: ModerationStatus;
  limit: number;
  offset: number;
}): Promise<AdminModerationListResponse> {
  const where: Prisma.ChatMessageWhereInput = {
    ...(params.matchId ? { matchId: params.matchId } : {}),
    ...(params.status ? { moderationStatus: params.status } : {}),
  };

  const [rows, total] = await Promise.all([
    prisma.chatMessage.findMany({
      where,
      include: {
        user: { select: { id: true, name: true, avatarUrl: true } },
      },
      orderBy: [{ createdAt: 'desc' }],
      take: params.limit,
      skip: params.offset,
    }),
    prisma.chatMessage.count({ where }),
  ]);

  return {
    messages: rows.map(toAdminModerationDto),
    total,
  };
}
