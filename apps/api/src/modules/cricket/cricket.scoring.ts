import type { BallExtraType, InningsStatus } from '@krikbuzz/shared';
import {
  BALLS_PER_OVER,
  isBowlerWicket,
  isLegalExtra,
  maxLegalBallsForOvers,
  shouldSwapStrikeFromRuns,
  validateDelivery,
} from './cricket.rules.js';
import type {
  AppliedDeliveryResult,
  DeliveryInput,
  InningsState,
  InningsTerminationReason,
} from './cricket.types.js';

export function applyDelivery(
  state: InningsState,
  input: DeliveryInput,
  nextBatterId: string | null = null,
): AppliedDeliveryResult {
  validateDelivery(input, state);

  const extraType: BallExtraType = input.extraType ?? 'NONE';
  const extraRuns = input.extraRuns ?? 0;
  const batRuns = input.batRuns;
  const totalRuns = batRuns + extraRuns;
  const isLegal = isLegalExtra(extraType);
  const isWicket = Boolean(input.isWicket);
  const wicketType = isWicket ? (input.wicketType ?? null) : null;
  const dismissedPlayerId = isWicket ? (input.dismissedPlayerId ?? input.batterId) : null;
  const fielderId = isWicket ? (input.fielderId ?? null) : null;
  const bowlerGetsWicket = isWicket && isBowlerWicket(wicketType);

  const overNumber = Math.floor(state.legalBalls / BALLS_PER_OVER);
  const deliveryNumber = state.currentOverDeliveries + 1;

  const nextLegalBalls = state.legalBalls + (isLegal ? 1 : 0);
  const ballNumber = isLegal
    ? (state.legalBalls % BALLS_PER_OVER) + 1
    : state.legalBalls % BALLS_PER_OVER;

  const nextTotalRuns = state.totalRuns + totalRuns;
  const nextExtras = state.extras + extraRuns;
  const nextTotalWickets = state.totalWickets + (isWicket && wicketType !== 'RETIRED_HURT' ? 1 : 0);

  const maxWickets = Math.max(1, state.totalPlayersPerTeam - 1);
  const maxLegalBalls = maxLegalBallsForOvers(state.maxOvers);

  const targetReached = state.target !== null && nextTotalRuns >= state.target;
  const allOut = nextTotalWickets >= maxWickets;
  const oversCompleted = nextLegalBalls >= maxLegalBalls;
  const isOverComplete = isLegal && nextLegalBalls > 0 && nextLegalBalls % BALLS_PER_OVER === 0;

  let terminationReason: InningsTerminationReason | null = null;
  if (targetReached) {
    terminationReason = 'TARGET_REACHED';
  } else if (allOut) {
    terminationReason = 'ALL_OUT';
  } else if (oversCompleted) {
    terminationReason = 'OVERS_COMPLETED';
  }

  const isInningsComplete = terminationReason !== null;
  const nextInningsStatus: InningsStatus = isInningsComplete ? 'COMPLETED' : 'IN_PROGRESS';

  // Strike rotation & incoming batter handling.
  let nextStrikerId: string | null = input.batterId;
  let nextNonStrikerId: string | null = input.nonStrikerId;

  if (isInningsComplete) {
    // Keep last active crease pair readable for completed scorecard state.
    if (isWicket && dismissedPlayerId === nextStrikerId) {
      nextStrikerId = null;
    } else if (isWicket && dismissedPlayerId === nextNonStrikerId) {
      nextNonStrikerId = null;
    }
  } else if (isWicket && dismissedPlayerId) {
    // For run-outs, batters may have crossed before the dismissal.
    if (wicketType === 'RUN_OUT' && input.crossedOnRunOut) {
      const temp = nextStrikerId;
      nextStrikerId = nextNonStrikerId;
      nextNonStrikerId = temp;
    }

    // Place incoming batter at the dismissed player's current end.
    if (dismissedPlayerId === nextStrikerId) {
      nextStrikerId = nextBatterId;
    } else if (dismissedPlayerId === nextNonStrikerId) {
      nextNonStrikerId = nextBatterId;
    }

    // End-of-over swap still applies if the dismissal happened on ball 6.
    if (isOverComplete) {
      const temp = nextStrikerId;
      nextStrikerId = nextNonStrikerId;
      nextNonStrikerId = temp;
    }
  } else {
    const swapFromRuns = shouldSwapStrikeFromRuns(extraType, batRuns, extraRuns, false);
    if (swapFromRuns) {
      const temp = nextStrikerId;
      nextStrikerId = nextNonStrikerId;
      nextNonStrikerId = temp;
    }

    if (isOverComplete) {
      const temp = nextStrikerId;
      nextStrikerId = nextNonStrikerId;
      nextNonStrikerId = temp;
    }
  }

  return {
    overNumber,
    ballNumber,
    deliveryNumber,
    batRuns,
    extraRuns,
    totalRuns,
    extraType,
    isLegal,
    isWicket,
    wicketType,
    dismissedPlayerId,
    fielderId,
    isBowlerWicket: bowlerGetsWicket,
    nextTotalRuns,
    nextTotalWickets,
    nextLegalBalls,
    nextExtras,
    nextStrikerId,
    nextNonStrikerId,
    nextLastBowlerId: isOverComplete ? input.bowlerId : state.lastBowlerId,
    isOverComplete,
    isInningsComplete,
    terminationReason,
    nextInningsStatus,
    commentary: input.commentary ?? null,
  };
}
