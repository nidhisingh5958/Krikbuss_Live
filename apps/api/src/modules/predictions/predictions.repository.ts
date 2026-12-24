import { InningsStatus, MatchStatus, PredictionStatus, Prisma } from '@prisma/client';
import type {
  MyPredictionsResponse,
  PredictionDto,
  PredictionStatusResponse,
  SubmitPredictionRequest,
  SubmitPredictionResponse,
} from '@krikbuzz/shared';
import { prisma } from '../../infrastructure/prisma.js';
import { AppError } from '../../utils/AppError.js';
import {
  AVAILABLE_BUCKET_LABELS,
  bucketEnumToLabel,
  bucketLabelToEnum,
  deriveOutcome,
} from './predictions.scoring.js';

function toPredictionDto(row: {
  id: string;
  userId: string;
  matchId: string;
  cycleId: string;
  cycle: { cycleNumber: number };
  inningsId: string;
  inningsNumber: number;
  overNumber: number;
  bucket: Parameters<typeof bucketEnumToLabel>[0];
  actualRuns: number | null;
  actualBucket: Parameters<typeof bucketEnumToLabel>[0] | null;
  points: number;
  status: PredictionStatus;
  createdAt: Date;
  lockedAt: Date | null;
  scoredAt: Date | null;
}): PredictionDto {
  return {
    id: row.id,
    userId: row.userId,
    matchId: row.matchId,
    cycleId: row.cycleId,
    cycleNumber: row.cycle.cycleNumber,
    inningsId: row.inningsId,
    innings: row.inningsNumber,
    over: row.overNumber,
    bucket: bucketEnumToLabel(row.bucket),
    actualRuns: row.actualRuns,
    actualBucket: row.actualBucket ? bucketEnumToLabel(row.actualBucket) : null,
    points: row.points,
    outcome: deriveOutcome(row.bucket, row.actualBucket),
    status: row.status,
    submittedAt: row.createdAt.toISOString(),
    lockedAt: row.lockedAt ? row.lockedAt.toISOString() : null,
    scoredAt: row.scoredAt ? row.scoredAt.toISOString() : null,
  };
}

/**
 * Computes the 1-indexed first unstarted over for an innings.
 * Crucially checks BOTH completed overs (`legalBalls`) AND whether ANY delivery
 * (even a wide or no-ball!) has already been bowled in the current over.
 */
async function computeNextEligibleOver(
  tx: Prisma.TransactionClient | typeof prisma,
  innings: { id: string; legalBalls: number; status: InningsStatus },
  maxOvers: number,
): Promise<{ currentOver: number; nextEligibleOver: number | null }> {
  const zeroIdxCurrentOver = Math.floor(innings.legalBalls / 6);
  const currentOver = zeroIdxCurrentOver + 1;

  if (innings.status === InningsStatus.COMPLETED) {
    return { currentOver, nextEligibleOver: null };
  }

  // Has ANY ball (legal OR illegal) already started this over?
  const ballsInCurrentOver = await tx.ball.count({
    where: {
      inningsId: innings.id,
      overNumber: zeroIdxCurrentOver,
    },
  });

  const candidate = ballsInCurrentOver > 0 ? zeroIdxCurrentOver + 2 : zeroIdxCurrentOver + 1;
  return {
    currentOver,
    nextEligibleOver: candidate <= maxOvers ? candidate : null,
  };
}

/**
 * Submits a prediction inside a PostgreSQL transaction locking the `matches` row (`FOR UPDATE`)
 * — the exact same lock acquired by `recordBallTransaction`!
 *
 * Guarantees strict serializability between a prediction submission and the first delivery
 * of that over: a concurrent request is either accepted strictly BEFORE ball 1 commits,
 * or rejected cleanly with 409 OVER_ALREADY_STARTED after ball 1 commits.
 */
export async function submitPredictionTransaction(
  userId: string,
  matchId: string,
  input: SubmitPredictionRequest,
): Promise<SubmitPredictionResponse> {
  return prisma.$transaction(
    async (tx) => {
      const locked = await tx.$queryRaw<Array<{ id: string; active_cycle_number: number }>>(
        Prisma.sql`SELECT id, active_cycle_number FROM matches WHERE id = ${matchId} FOR UPDATE`,
      );

      if (locked.length === 0) {
        throw new AppError(`Match not found: ${matchId}`, {
          statusCode: 404,
          code: 'MATCH_NOT_FOUND',
        });
      }

      const match = await tx.match.findUniqueOrThrow({
        where: { id: matchId },
        select: {
          id: true,
          status: true,
          maxOvers: true,
          currentInnings: true,
          activeCycleNumber: true,
        },
      });

      if (
        match.status === MatchStatus.COMPLETED ||
        match.status === MatchStatus.ABANDONED ||
        match.status === MatchStatus.INNINGS_BREAK
      ) {
        throw new AppError('Prediction window is closed for this match state', {
          statusCode: 409,
          code: 'PREDICTION_WINDOW_CLOSED',
        });
      }

      const cycle = await tx.matchCycle.findUnique({
        where: {
          matchId_cycleNumber: {
            matchId: match.id,
            cycleNumber: match.activeCycleNumber,
          },
        },
        select: { id: true, cycleNumber: true },
      });

      if (!cycle) {
        throw new AppError('Active match cycle not found', {
          statusCode: 404,
          code: 'CYCLE_NOT_FOUND',
        });
      }

      if (input.innings > match.currentInnings) {
        throw new AppError('Predictions are not open for a future innings', {
          statusCode: 409,
          code: 'INNINGS_NOT_ACTIVE',
        });
      }

      const innings = await tx.innings.findUnique({
        where: {
          cycleId_inningsNumber: {
            cycleId: cycle.id,
            inningsNumber: input.innings,
          },
        },
        select: { id: true, inningsNumber: true, legalBalls: true, status: true },
      });

      if (!innings) {
        throw new AppError(`Innings ${input.innings} not found for active cycle`, {
          statusCode: 404,
          code: 'INNINGS_NOT_FOUND',
        });
      }

      if (innings.status === InningsStatus.COMPLETED) {
        throw new AppError('Cannot predict overs in a completed innings', {
          statusCode: 409,
          code: 'INNINGS_ALREADY_COMPLETED',
        });
      }

      if (input.over > match.maxOvers) {
        throw new AppError(`Over must be between 1 and ${match.maxOvers}`, {
          statusCode: 400,
          code: 'INVALID_OVER',
        });
      }

      const zeroIndexedTargetOver = input.over - 1;
      const completedOvers = Math.floor(innings.legalBalls / 6);

      if (input.over <= completedOvers) {
        throw new AppError(`Over ${input.over} has already been completed`, {
          statusCode: 409,
          code: 'OVER_ALREADY_STARTED',
        });
      }

      // Check whether ANY delivery (including WIDE or NO_BALL) already began this over.
      const startedCount = await tx.ball.count({
        where: {
          inningsId: innings.id,
          overNumber: zeroIndexedTargetOver,
        },
      });

      if (startedCount > 0) {
        throw new AppError(`Over ${input.over} has already started and is locked`, {
          statusCode: 409,
          code: 'OVER_ALREADY_STARTED',
        });
      }

      let created;
      try {
        created = await tx.prediction.create({
          data: {
            userId,
            matchId: match.id,
            cycleId: cycle.id,
            inningsId: innings.id,
            inningsNumber: innings.inningsNumber,
            overNumber: input.over,
            bucket: bucketLabelToEnum(input.bucket),
            status: PredictionStatus.PENDING,
            points: 0,
            isScored: false,
          },
        });
      } catch (error) {
        if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
          throw new AppError('You have already submitted a prediction for this over', {
            statusCode: 409,
            code: 'PREDICTION_ALREADY_EXISTS',
          });
        }
        throw error;
      }

      return {
        success: true,
        prediction: {
          id: created.id,
          matchId: created.matchId,
          cycleId: created.cycleId,
          innings: created.inningsNumber,
          over: created.overNumber,
          bucket: input.bucket,
          status: created.status,
        },
      };
    },
    { maxWait: 5_000, timeout: 10_000 },
  );
}

export async function getPredictionStatus(
  matchId: string,
  userId: string | null,
): Promise<PredictionStatusResponse> {
  const match = await prisma.match.findUnique({
    where: { id: matchId },
    select: {
      id: true,
      status: true,
      maxOvers: true,
      currentInnings: true,
      activeCycleNumber: true,
    },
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
    select: { id: true, cycleNumber: true },
  });

  if (!cycle) {
    return {
      matchId: match.id,
      cycleId: null,
      cycleNumber: match.activeCycleNumber,
      currentInnings: match.currentInnings,
      currentOver: 1,
      nextEligibleOver: null,
      maxOvers: match.maxOvers,
      isWindowOpen: false,
      reasonClosed: 'No active match cycle.',
      hasPredicted: false,
      existingPrediction: null,
      latestScoredPrediction: null,
      availableBuckets: AVAILABLE_BUCKET_LABELS,
    };
  }

  const innings = await prisma.innings.findUnique({
    where: {
      cycleId_inningsNumber: {
        cycleId: cycle.id,
        inningsNumber: match.currentInnings,
      },
    },
    select: { id: true, legalBalls: true, status: true },
  });

  if (!innings) {
    return {
      matchId: match.id,
      cycleId: cycle.id,
      cycleNumber: cycle.cycleNumber,
      currentInnings: match.currentInnings,
      currentOver: 1,
      nextEligibleOver: null,
      maxOvers: match.maxOvers,
      isWindowOpen: false,
      reasonClosed: 'Innings has not started.',
      hasPredicted: false,
      existingPrediction: null,
      latestScoredPrediction: null,
      availableBuckets: AVAILABLE_BUCKET_LABELS,
    };
  }

  const { currentOver, nextEligibleOver } = await computeNextEligibleOver(
    prisma,
    innings,
    match.maxOvers,
  );

  let reasonClosed: string | null = null;
  if (match.status === MatchStatus.COMPLETED) {
    reasonClosed = 'Match has completed.';
  } else if (match.status === MatchStatus.INNINGS_BREAK) {
    reasonClosed = 'Innings break — waiting for the next innings.';
  } else if (match.status === MatchStatus.ABANDONED) {
    reasonClosed = 'Match was abandoned.';
  } else if (nextEligibleOver === null) {
    reasonClosed = 'All overs in this innings have started.';
  }

  let existingPrediction: PredictionDto | null = null;
  let latestScoredPrediction: PredictionDto | null = null;

  if (userId) {
    if (nextEligibleOver !== null) {
      const existingRow = await prisma.prediction.findUnique({
        where: {
          userId_matchId_cycleId_inningsId_overNumber: {
            userId,
            matchId: match.id,
            cycleId: cycle.id,
            inningsId: innings.id,
            overNumber: nextEligibleOver,
          },
        },
        include: { cycle: { select: { cycleNumber: true } } },
      });
      if (existingRow) {
        existingPrediction = toPredictionDto(existingRow);
      }
    }

    const latestScored = await prisma.prediction.findFirst({
      where: {
        userId,
        matchId: match.id,
        cycleId: cycle.id,
        status: PredictionStatus.SCORED,
      },
      include: { cycle: { select: { cycleNumber: true } } },
      orderBy: [{ scoredAt: 'desc' }, { createdAt: 'desc' }],
    });
    if (latestScored) {
      latestScoredPrediction = toPredictionDto(latestScored);
    }
  }

  const isWindowOpen = reasonClosed === null && nextEligibleOver !== null;

  return {
    matchId: match.id,
    cycleId: cycle.id,
    cycleNumber: cycle.cycleNumber,
    currentInnings: match.currentInnings,
    currentOver,
    nextEligibleOver,
    maxOvers: match.maxOvers,
    isWindowOpen,
    reasonClosed,
    hasPredicted: existingPrediction !== null,
    existingPrediction,
    latestScoredPrediction,
    availableBuckets: AVAILABLE_BUCKET_LABELS,
  };
}

export async function getUserPredictionsForMatch(params: {
  userId: string;
  matchId: string;
  cycleId?: string;
  innings?: number;
  status?: PredictionStatus;
  limit: number;
  offset: number;
}): Promise<MyPredictionsResponse> {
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

  const where: Prisma.PredictionWhereInput = {
    userId: params.userId,
    matchId: params.matchId,
    ...(params.cycleId ? { cycleId: params.cycleId } : {}),
    ...(params.innings ? { inningsNumber: params.innings } : {}),
    ...(params.status ? { status: params.status } : {}),
  };

  const [rows, total] = await Promise.all([
    prisma.prediction.findMany({
      where,
      include: { cycle: { select: { cycleNumber: true } } },
      orderBy: [{ createdAt: 'desc' }],
      take: params.limit,
      skip: params.offset,
    }),
    prisma.prediction.count({ where }),
  ]);

  return {
    matchId: params.matchId,
    predictions: rows.map(toPredictionDto),
    total,
    limit: params.limit,
    offset: params.offset,
  };
}
