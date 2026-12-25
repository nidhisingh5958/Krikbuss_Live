import {
  aiCommentaryOutputSchema,
  type BallCommentaryResponse,
  type CommentaryDto,
  type CommentaryListResponse,
} from '@krikbuzz/shared';
import { CommentaryStatus, type Prisma } from '@prisma/client';
import { env } from '../../../config/env.js';
import { logger } from '../../../config/logger.js';
import { prisma } from '../../../infrastructure/prisma.js';
import { AppError } from '../../../utils/AppError.js';
import { computeRunRate, formatOvers } from '../../cricket/cricket.engine.js';
import { aiEventBus } from '../ai.events.js';
import { aiMetrics } from '../ai.metrics.js';
import { AiProviderError, type AiProvider } from '../providers/ai-provider.interface.js';
import {
  createConfiguredAiProviders,
  runWithAiProviders,
  sanitizeErrorText,
} from '../providers/configured-provider.js';
import {
  COMMENTARY_SYSTEM_PROMPT,
  buildCommentaryUserPrompt,
  type BallCommentaryContext,
} from './commentary.prompt.js';
import { toCommentaryDto } from './commentary.schema.js';

/**
 * Transactionally creates a durable PENDING commentary job row alongside the ball.
 * Guarantees zero lost commentary jobs even if the process crashes before Redis enqueue.
 */
export async function createPendingCommentaryTx(
  tx: Prisma.TransactionClient,
  input: {
    matchId: string;
    cycleId: string | null;
    inningsId: string;
    ballId: string;
    ballSeq: number;
  },
): Promise<{ id: string }> {
  return tx.commentary.upsert({
    where: { ballId: input.ballId },
    update: {},
    create: {
      matchId: input.matchId,
      cycleId: input.cycleId,
      inningsId: input.inningsId,
      ballId: input.ballId,
      ballSeq: input.ballSeq,
      text: '',
      content: null,
      status: CommentaryStatus.PENDING,
      retryCount: 0,
    },
    select: { id: true },
  });
}

async function buildBallContext(ballId: string): Promise<BallCommentaryContext | null> {
  const ball = await prisma.ball.findUnique({
    where: { id: ballId },
    include: {
      batter: { select: { name: true } },
      nonStriker: { select: { name: true } },
      bowler: { select: { name: true } },
      dismissedPlayer: { select: { name: true } },
      fielder: { select: { name: true } },
      innings: {
        include: {
          battingTeam: { select: { name: true } },
          bowlingTeam: { select: { name: true } },
        },
      },
    },
  });

  if (!ball) {
    return null;
  }

  // Compute exact innings totals up to and including THIS ball (not future balls).
  const totals = await prisma.ball.aggregate({
    where: {
      inningsId: ball.inningsId,
      seq: { lte: ball.seq },
    },
    _sum: {
      totalRuns: true,
    },
  });

  const [wicketsCount, legalBallsCount, previousBall] = await Promise.all([
    prisma.ball.count({
      where: {
        inningsId: ball.inningsId,
        seq: { lte: ball.seq },
        isWicket: true,
        wicketType: { not: 'RETIRED_HURT' },
      },
    }),
    prisma.ball.count({
      where: {
        inningsId: ball.inningsId,
        seq: { lte: ball.seq },
        isLegal: true,
      },
    }),
    prisma.ball.findFirst({
      where: {
        inningsId: ball.inningsId,
        seq: { lt: ball.seq },
      },
      orderBy: { seq: 'desc' },
      select: {
        overNumber: true,
        ballNumber: true,
        totalRuns: true,
        extraType: true,
        isWicket: true,
      },
    }),
  ]);

  const runs = totals._sum.totalRuns ?? 0;

  return {
    matchId: ball.matchId,
    cycleId: ball.cycleId,
    inningsNumber: ball.innings.inningsNumber,
    overNumber: ball.overNumber,
    deliveryNumber: ball.deliveryNumber,
    ballNumber: ball.ballNumber,
    batterName: ball.batter.name,
    nonStrikerName: ball.nonStriker?.name ?? null,
    bowlerName: ball.bowler.name,
    battingTeam: ball.innings.battingTeam.name,
    bowlingTeam: ball.innings.bowlingTeam.name,
    batRuns: ball.batRuns,
    extraRuns: ball.extraRuns,
    totalRuns: ball.totalRuns,
    extraType: ball.extraType,
    isLegal: ball.isLegal,
    isWicket: ball.isWicket,
    wicketType: ball.wicketType,
    dismissedPlayerName: ball.dismissedPlayer?.name ?? null,
    fielderName: ball.fielder?.name ?? null,
    inningsScore: {
      runs,
      wickets: wicketsCount,
      legalBalls: legalBallsCount,
      overs: formatOvers(legalBallsCount),
      runRate: computeRunRate(runs, legalBallsCount),
    },
    previousBallSummary: previousBall
      ? `${previousBall.overNumber}.${previousBall.ballNumber}: ${previousBall.totalRuns} run(s)${previousBall.extraType !== 'NONE' ? ` (${previousBall.extraType})` : ''}${previousBall.isWicket ? ', WICKET' : ''}`
      : null,
  };
}

export interface ProcessCommentaryResult {
  status: 'generated' | 'skipped' | 'retrying' | 'failed';
  commentary: CommentaryDto | null;
}

export async function processCommentaryJob(
  ballId: string,
  options: {
    providers?: AiProvider[];
    attemptNumber?: number;
    maxRetries?: number;
  } = {},
): Promise<ProcessCommentaryResult> {
  const maxRetries = options.maxRetries ?? env.AI_COMMENTARY_MAX_RETRIES;
  const existing = await prisma.commentary.findUnique({ where: { ballId } });

  // Idempotency guard: never regenerate an already-finalized commentary row.
  if (existing?.status === CommentaryStatus.GENERATED) {
    return { status: 'skipped', commentary: toCommentaryDto(existing) };
  }

  const context = await buildBallContext(ballId);
  if (!context) {
    logger.warn({ ballId }, 'Ball disappeared before commentary generation; skipping');
    return { status: 'skipped', commentary: null };
  }

  // Ensure durable row exists even if called directly in tests/recovery.
  const ballMeta = existing
    ? null
    : await prisma.ball.findUnique({
        where: { id: ballId },
        select: { matchId: true, cycleId: true, inningsId: true, seq: true },
      });

  if (!existing && ballMeta) {
    await prisma.commentary.upsert({
      where: { ballId },
      update: {},
      create: {
        matchId: ballMeta.matchId,
        cycleId: ballMeta.cycleId,
        inningsId: ballMeta.inningsId,
        ballId,
        ballSeq: ballMeta.seq,
        text: '',
        content: null,
        status: CommentaryStatus.PENDING,
        retryCount: 0,
      },
    });
  }

  const providers = options.providers ?? createConfiguredAiProviders('commentary');
  const startedAt = Date.now();

  try {
    const result = await runWithAiProviders(providers, {
      task: 'commentary',
      systemPrompt: COMMENTARY_SYSTEM_PROMPT,
      userPrompt: buildCommentaryUserPrompt(context),
      schema: aiCommentaryOutputSchema,
      temperature: 0.4,
      maxOutputTokens: 160,
    });

    const now = new Date();
    const updated = await prisma.commentary.update({
      where: { ballId },
      data: {
        content: result.data.commentary,
        text: result.data.commentary,
        status: CommentaryStatus.GENERATED,
        provider: result.provider,
        model: result.model,
        lastError: null,
        generatedAt: now,
      },
    });

    aiMetrics.commentaryGenerated += 1;
    aiMetrics.recordCommentaryLatency(Date.now() - startedAt);

    // Emit event strictly AFTER PostgreSQL persistence succeeds.
    aiEventBus.emit({
      type: 'commentary.generated',
      matchId: updated.matchId,
      cycleId: updated.cycleId,
      ballId: updated.ballId,
      ballSeq: updated.ballSeq,
      commentary: {
        id: updated.id,
        content: result.data.commentary,
        provider: updated.provider,
        model: updated.model,
        generatedAt: now.toISOString(),
      },
    });

    return { status: 'generated', commentary: toCommentaryDto(updated) };
  } catch (error) {
    const errMsg = sanitizeErrorText(
      error instanceof Error ? error.message : 'Commentary generation failed',
    );
    const isRetryable = error instanceof AiProviderError ? error.retryable : true;
    const currentRetry = (existing?.retryCount ?? 0) + 1;
    const shouldFailPermanently =
      !isRetryable || (options.attemptNumber ?? currentRetry) >= maxRetries;

    const updated = await prisma.commentary.update({
      where: { ballId },
      data: {
        retryCount: currentRetry,
        lastError: errMsg,
        status: shouldFailPermanently ? CommentaryStatus.FAILED : CommentaryStatus.PENDING,
      },
    });

    if (shouldFailPermanently) {
      aiMetrics.commentaryFailed += 1;
      logger.warn(
        { ballId, retryCount: currentRetry, err: errMsg },
        'Commentary job marked FAILED',
      );
      return { status: 'failed', commentary: toCommentaryDto(updated) };
    }

    aiMetrics.commentaryRetries += 1;
    throw error;
  }
}

export async function listMatchCommentaries(
  matchId: string,
  query: { cycleId?: string; sinceSeq: number; limit: number },
): Promise<CommentaryListResponse> {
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

  let resolvedCycleId: string | null = query.cycleId ?? null;
  if (!resolvedCycleId) {
    const activeCycle = await prisma.matchCycle.findUnique({
      where: {
        matchId_cycleNumber: {
          matchId: match.id,
          cycleNumber: match.activeCycleNumber,
        },
      },
      select: { id: true },
    });
    resolvedCycleId = activeCycle?.id ?? null;
  }

  const rows = await prisma.commentary.findMany({
    where: {
      matchId: match.id,
      ...(resolvedCycleId ? { cycleId: resolvedCycleId } : {}),
      ballSeq: { gt: query.sinceSeq },
    },
    orderBy: { ballSeq: 'asc' },
    take: query.limit + 1,
  });

  const hasMore = rows.length > query.limit;
  const trimmed = hasMore ? rows.slice(0, query.limit) : rows;

  return {
    matchId: match.id,
    cycleId: resolvedCycleId,
    sinceSeq: query.sinceSeq,
    hasMore,
    commentaries: trimmed.map(toCommentaryDto),
  };
}

export async function getBallCommentary(
  matchId: string,
  ballId: string,
): Promise<BallCommentaryResponse> {
  const commentary = await prisma.commentary.findFirst({
    where: { matchId, ballId },
  });

  if (!commentary) {
    throw new AppError('Commentary not found for the requested ball', {
      statusCode: 404,
      code: 'COMMENTARY_NOT_FOUND',
    });
  }

  return {
    matchId,
    ballId,
    commentary: toCommentaryDto(commentary),
  };
}
