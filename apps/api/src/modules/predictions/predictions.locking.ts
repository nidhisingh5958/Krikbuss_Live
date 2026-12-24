import { PredictionStatus, type Prisma } from '@prisma/client';
import type { LockOverResult } from './predictions.types.js';

/**
 * Atomically locks all `PENDING` predictions for an over inside the same transaction
 * that records the very first delivery (legal OR illegal — including wides and no-balls).
 */
export async function lockPredictionsForOverTx(
  tx: Prisma.TransactionClient,
  params: {
    inningsId: string;
    inningsNumber: number;
    zeroIndexedOverNumber: number; // matches Ball.overNumber
  },
): Promise<LockOverResult> {
  const apiOver = params.zeroIndexedOverNumber + 1;
  const now = new Date();

  const updated = await tx.prediction.updateMany({
    where: {
      inningsId: params.inningsId,
      overNumber: apiOver,
      status: PredictionStatus.PENDING,
    },
    data: {
      status: PredictionStatus.LOCKED,
      lockedAt: now,
    },
  });

  return {
    lockedCount: updated.count,
    over: apiOver,
    inningsNumber: params.inningsNumber,
  };
}
