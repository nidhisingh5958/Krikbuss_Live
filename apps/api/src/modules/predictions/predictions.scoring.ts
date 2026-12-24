import { PredictionBucket, PredictionStatus, type Prisma } from '@prisma/client';
import type { PredictionBucketLabel, PredictionOutcome } from '@krikbuzz/shared';
import type { OverScoringResult } from './predictions.types.js';

export const AVAILABLE_BUCKET_LABELS: PredictionBucketLabel[] = ['0-5', '6-10', '11+'];

const LABEL_TO_ENUM: Record<PredictionBucketLabel, PredictionBucket> = {
  '0-5': PredictionBucket.ZERO_TO_FIVE,
  '6-10': PredictionBucket.SIX_TO_TEN,
  '11+': PredictionBucket.ELEVEN_PLUS,
};

const ENUM_TO_LABEL: Record<PredictionBucket, PredictionBucketLabel> = {
  [PredictionBucket.ZERO_TO_FIVE]: '0-5',
  [PredictionBucket.SIX_TO_TEN]: '6-10',
  [PredictionBucket.ELEVEN_PLUS]: '11+',
};

const ENUM_TO_INDEX: Record<PredictionBucket, number> = {
  [PredictionBucket.ZERO_TO_FIVE]: 0,
  [PredictionBucket.SIX_TO_TEN]: 1,
  [PredictionBucket.ELEVEN_PLUS]: 2,
};

export function bucketLabelToEnum(label: PredictionBucketLabel): PredictionBucket {
  return LABEL_TO_ENUM[label];
}

export function bucketEnumToLabel(bucket: PredictionBucket): PredictionBucketLabel {
  return ENUM_TO_LABEL[bucket];
}

export function runsToBucketEnum(totalRuns: number): PredictionBucket {
  if (totalRuns <= 5) {
    return PredictionBucket.ZERO_TO_FIVE;
  }
  if (totalRuns <= 10) {
    return PredictionBucket.SIX_TO_TEN;
  }
  return PredictionBucket.ELEVEN_PLUS;
}

export function runsToBucketLabel(totalRuns: number): PredictionBucketLabel {
  return bucketEnumToLabel(runsToBucketEnum(totalRuns));
}

export function scorePrediction(
  predicted: PredictionBucket,
  actual: PredictionBucket,
): { points: number; outcome: PredictionOutcome } {
  const diff = Math.abs(ENUM_TO_INDEX[predicted] - ENUM_TO_INDEX[actual]);
  if (diff === 0) {
    return { points: 10, outcome: 'EXACT' };
  }
  if (diff === 1) {
    return { points: 3, outcome: 'ADJACENT' };
  }
  return { points: 0, outcome: 'INCORRECT' };
}

export function deriveOutcome(
  predicted: PredictionBucket,
  actual: PredictionBucket | null,
): PredictionOutcome | null {
  if (!actual) {
    return null;
  }
  return scorePrediction(predicted, actual).outcome;
}

/**
 * Pure total team runs across all deliveries (including wides, no-balls, byes, leg-byes, penalties)
 * strictly belonging to a single over.
 */
export function computeOverTotalRuns(ballsInOver: Array<{ totalRuns: number }>): number {
  let sum = 0;
  for (const ball of ballsInOver) {
    sum += ball.totalRuns;
  }
  return sum;
}

/**
 * Idempotently scores all unfinalized (`PENDING` or `LOCKED`) predictions for a completed over
 * inside an active Prisma transaction. Calling this multiple times for the same over is a safe no-op
 * once predictions are marked `SCORED`.
 */
export async function scoreCompletedOverTx(
  tx: Prisma.TransactionClient,
  params: {
    inningsId: string;
    inningsNumber: number;
    zeroIndexedOverNumber: number; // matches Ball.overNumber
  },
): Promise<OverScoringResult> {
  const apiOver = params.zeroIndexedOverNumber + 1;

  // Authoritative over total directly from persisted balls (includes ALL extras).
  const balls = await tx.ball.findMany({
    where: {
      inningsId: params.inningsId,
      overNumber: params.zeroIndexedOverNumber,
    },
    select: { totalRuns: true },
  });

  const actualRuns = computeOverTotalRuns(balls);
  const actualBucketEnum = runsToBucketEnum(actualRuns);
  const actualBucketLabel = bucketEnumToLabel(actualBucketEnum);

  // Lock matching unscored prediction rows to prevent concurrent double-scoring.
  const unscored = await tx.prediction.findMany({
    where: {
      inningsId: params.inningsId,
      overNumber: apiOver,
      status: { in: [PredictionStatus.PENDING, PredictionStatus.LOCKED] },
    },
    select: { id: true, bucket: true },
  });

  if (unscored.length === 0) {
    return {
      inningsId: params.inningsId,
      inningsNumber: params.inningsNumber,
      over: apiOver,
      actualRuns,
      actualBucket: actualBucketLabel,
      scoredCount: 0,
    };
  }

  const now = new Date();
  let scoredCount = 0;

  for (const pred of unscored) {
    const { points } = scorePrediction(pred.bucket, actualBucketEnum);
    // Conditional updateMany guarantees strict idempotency even under parallel calls.
    const updated = await tx.prediction.updateMany({
      where: {
        id: pred.id,
        status: { in: [PredictionStatus.PENDING, PredictionStatus.LOCKED] },
      },
      data: {
        actualRuns,
        actualBucket: actualBucketEnum,
        points,
        status: PredictionStatus.SCORED,
        isScored: true,
        lockedAt: now,
        scoredAt: now,
      },
    });
    scoredCount += updated.count;
  }

  return {
    inningsId: params.inningsId,
    inningsNumber: params.inningsNumber,
    over: apiOver,
    actualRuns,
    actualBucket: actualBucketLabel,
    scoredCount,
  };
}

/**
 * Cancels any `PENDING` predictions for future unstarted overs when an innings finishes early
 * (e.g., all-out or target chased) so predictions never dangle indefinitely.
 */
export async function cancelUnstartedPredictionsTx(
  tx: Prisma.TransactionClient,
  inningsId: string,
): Promise<number> {
  const result = await tx.prediction.updateMany({
    where: {
      inningsId,
      status: PredictionStatus.PENDING,
    },
    data: {
      status: PredictionStatus.CANCELLED,
    },
  });
  return result.count;
}
