import type { InningsSummaryDto } from '@krikbuzz/shared';
import { CommentaryStatus } from '@prisma/client';
import { z } from 'zod';
import { logger } from '../../../config/logger.js';
import { prisma } from '../../../infrastructure/prisma.js';
import { AppError } from '../../../utils/AppError.js';
import { computeInningsScorecard } from '../../cricket/cricket.engine.js';
import {
  toBallCalcRecord,
  toPlayerSummary,
  toTeamSummary,
} from '../../cricket/cricket.repository.js';
import type { AiProvider } from '../providers/ai-provider.interface.js';
import {
  createConfiguredAiProviders,
  runWithAiProviders,
  sanitizeErrorText,
} from '../providers/configured-provider.js';

const inningsSummaryOutputSchema = z.object({
  summary: z
    .string()
    .transform((v) => v.trim())
    .refine((v) => v.length >= 10 && v.length <= 1000, 'Invalid innings summary length'),
});

const INNINGS_SUMMARY_PROMPT = `You are a concise cricket analyst summarizing a completed innings for Krikbuzz Live.
Rules:
1. Use ONLY the provided innings JSON facts.
2. Never invent player names, shots, records, or match results.
3. Write 2 to 3 clear sentences summarizing score, top batter, leading bowler, and extras/run rate.
4. Return ONLY valid JSON: { "summary": "..." }`;

function toSummaryDto(row: {
  id: string;
  matchId: string;
  cycleId: string | null;
  inningsId: string;
  inningsNumber: number;
  content: string | null;
  status: CommentaryStatus;
  provider: string | null;
  model: string | null;
  generatedAt: Date | null;
  updatedAt: Date;
}): InningsSummaryDto {
  return {
    id: row.id,
    matchId: row.matchId,
    cycleId: row.cycleId,
    inningsId: row.inningsId,
    inningsNumber: row.inningsNumber,
    content: row.status === CommentaryStatus.GENERATED ? row.content : null,
    status: row.status,
    provider: row.provider,
    model: row.model,
    generatedAt: row.generatedAt ? row.generatedAt.toISOString() : null,
    updatedAt: row.updatedAt.toISOString(),
  };
}

export async function generateInningsSummaryAsync(
  inningsId: string,
  options: { providers?: AiProvider[] } = {},
): Promise<InningsSummaryDto | null> {
  const existing = await prisma.inningsSummary.findUnique({ where: { inningsId } });
  if (existing?.status === CommentaryStatus.GENERATED) {
    return toSummaryDto(existing);
  }

  const innings = await prisma.innings.findUnique({
    where: { id: inningsId },
    include: {
      match: { select: { id: true, maxOvers: true } },
      battingTeam: { include: { players: { orderBy: { battingOrder: 'asc' } } } },
      bowlingTeam: { include: { players: { orderBy: { battingOrder: 'asc' } } } },
      balls: { orderBy: { seq: 'asc' } },
    },
  });

  if (!innings) {
    return null;
  }

  await prisma.inningsSummary.upsert({
    where: { inningsId },
    update: {},
    create: {
      matchId: innings.matchId,
      cycleId: innings.cycleId,
      inningsId: innings.id,
      inningsNumber: innings.inningsNumber,
      status: CommentaryStatus.PENDING,
    },
  });

  const scorecard = computeInningsScorecard({
    inningsId: innings.id,
    inningsNumber: innings.inningsNumber,
    status: innings.status,
    battingTeam: toTeamSummary(innings.battingTeam),
    bowlingTeam: toTeamSummary(innings.bowlingTeam),
    battingPlayers: innings.battingTeam.players.map(toPlayerSummary),
    bowlingPlayers: innings.bowlingTeam.players.map(toPlayerSummary),
    balls: innings.balls.map(toBallCalcRecord),
    maxOvers: innings.match.maxOvers,
    target: null,
    currentStrikerId: null,
    currentNonStrikerId: null,
    currentBowlerId: null,
  });

  const topBatter = [...scorecard.batters].sort((a, b) => b.runs - a.runs)[0] ?? null;
  const topBowler =
    [...scorecard.bowlers].sort(
      (a, b) => b.wickets - a.wickets || a.runsConceded - b.runsConceded,
    )[0] ?? null;

  const providers = options.providers ?? createConfiguredAiProviders('summary');
  if (providers.length === 0) {
    return null;
  }

  try {
    const result = await runWithAiProviders(providers, {
      task: 'summary',
      systemPrompt: INNINGS_SUMMARY_PROMPT,
      userPrompt: JSON.stringify({
        inningsNumber: scorecard.inningsNumber,
        battingTeam: scorecard.battingTeam.name,
        bowlingTeam: scorecard.bowlingTeam.name,
        totalRuns: scorecard.totalRuns,
        totalWickets: scorecard.totalWickets,
        overs: scorecard.overs,
        runRate: scorecard.currentRunRate,
        extras: scorecard.extras.total,
        topBatter,
        topBowler,
      }),
      schema: inningsSummaryOutputSchema,
      temperature: 0.25,
      maxOutputTokens: 240,
    });

    const updated = await prisma.inningsSummary.update({
      where: { inningsId },
      data: {
        content: result.data.summary,
        status: CommentaryStatus.GENERATED,
        provider: result.provider,
        model: result.model,
        lastError: null,
        generatedAt: new Date(),
      },
    });
    return toSummaryDto(updated);
  } catch (error) {
    const errMsg = sanitizeErrorText(error instanceof Error ? error.message : 'Summary failed');
    logger.warn({ inningsId, err: errMsg }, 'Innings summary generation failed');
    const updated = await prisma.inningsSummary.update({
      where: { inningsId },
      data: {
        status: CommentaryStatus.FAILED,
        retryCount: { increment: 1 },
        lastError: errMsg,
      },
    });
    return toSummaryDto(updated);
  }
}

export async function getInningsSummary(
  matchId: string,
  inningsNumber: number,
  cycleId?: string,
): Promise<{ summary: InningsSummaryDto | null }> {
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

  let resolvedCycleId = cycleId;
  if (!resolvedCycleId) {
    const cycle = await prisma.matchCycle.findUnique({
      where: {
        matchId_cycleNumber: {
          matchId: match.id,
          cycleNumber: match.activeCycleNumber,
        },
      },
      select: { id: true },
    });
    resolvedCycleId = cycle?.id;
  }

  const row = await prisma.inningsSummary.findFirst({
    where: {
      matchId: match.id,
      inningsNumber,
      ...(resolvedCycleId ? { cycleId: resolvedCycleId } : {}),
    },
  });

  return { summary: row ? toSummaryDto(row) : null };
}
