import type { BallExtraType, WicketType } from '@krikbuzz/shared';
import { AppError } from '../../utils/AppError.js';
import type { DeliveryInput, InningsState } from './cricket.types.js';

export const BALLS_PER_OVER = 6;

const ILLEGAL_EXTRAS: ReadonlySet<BallExtraType> = new Set(['WIDE', 'NO_BALL']);

const NON_BOWLER_WICKETS: ReadonlySet<WicketType> = new Set([
  'RUN_OUT',
  'RETIRED_HURT',
  'RETIRED_OUT',
  'OBSTRUCTING_FIELD',
]);

const WICKETS_REQUIRING_OUT_PLAYER: ReadonlySet<WicketType> = new Set([
  'BOWLED',
  'CAUGHT',
  'LBW',
  'RUN_OUT',
  'STUMPED',
  'HIT_WICKET',
  'RETIRED_HURT',
  'RETIRED_OUT',
  'OBSTRUCTING_FIELD',
]);

export function isLegalExtra(extraType: BallExtraType): boolean {
  return !ILLEGAL_EXTRAS.has(extraType);
}

export function isBowlerWicket(wicketType: WicketType | null | undefined): boolean {
  if (!wicketType) {
    return false;
  }
  return !NON_BOWLER_WICKETS.has(wicketType);
}

export function isBatterRunsAllowedOnExtra(extraType: BallExtraType): boolean {
  return extraType === 'NONE' || extraType === 'NO_BALL';
}

export function formatOvers(legalBalls: number): string {
  const safeBalls = Math.max(0, Math.floor(legalBalls));
  const completedOvers = Math.floor(safeBalls / BALLS_PER_OVER);
  const ballsInCurrentOver = safeBalls % BALLS_PER_OVER;
  return `${completedOvers}.${ballsInCurrentOver}`;
}

export function roundToTwo(value: number): number {
  return Math.round(value * 100) / 100;
}

export function computeRunRate(runs: number, legalBalls: number): number {
  if (legalBalls <= 0) {
    return 0;
  }
  return roundToTwo((runs * BALLS_PER_OVER) / legalBalls);
}

export function computeRequiredRunRate(remainingRuns: number, remainingLegalBalls: number): number {
  if (remainingRuns <= 0) {
    return 0;
  }
  if (remainingLegalBalls <= 0) {
    return 0;
  }
  return roundToTwo((remainingRuns * BALLS_PER_OVER) / remainingLegalBalls);
}

export function computeStrikeRate(runs: number, ballsFaced: number): number {
  if (ballsFaced <= 0) {
    return 0;
  }
  return roundToTwo((runs * 100) / ballsFaced);
}

export function computeEconomy(runsConceded: number, legalBalls: number): number {
  if (legalBalls <= 0) {
    return 0;
  }
  return roundToTwo((runsConceded * BALLS_PER_OVER) / legalBalls);
}

export function maxLegalBallsForOvers(maxOvers: number): number {
  return Math.max(1, Math.floor(maxOvers)) * BALLS_PER_OVER;
}

export function bowlerConcedesRuns(
  extraType: BallExtraType,
  batRuns: number,
  extraRuns: number,
): number {
  switch (extraType) {
    case 'NONE':
      return batRuns + extraRuns;
    case 'WIDE':
      return extraRuns;
    case 'NO_BALL':
      return batRuns + extraRuns;
    case 'BYE':
    case 'LEG_BYE':
    case 'PENALTY':
      return 0;
  }
}

export function batterFacesBall(extraType: BallExtraType): boolean {
  return extraType !== 'WIDE';
}

export function shouldSwapStrikeFromRuns(
  extraType: BallExtraType,
  batRuns: number,
  extraRuns: number,
  crossedOnRunOut = false,
): boolean {
  if (crossedOnRunOut) {
    return true;
  }

  // Boundaries never swap strike.
  if (batRuns === 4 || batRuns === 6) {
    return false;
  }

  if (extraType === 'NONE' || extraType === 'NO_BALL') {
    return batRuns % 2 === 1;
  }

  if (extraType === 'BYE' || extraType === 'LEG_BYE') {
    return extraRuns % 2 === 1;
  }

  if (extraType === 'WIDE') {
    // 1 wide is the penalty; additional runs represent completed runs between wickets.
    const ranExtras = Math.max(0, extraRuns - 1);
    return ranExtras % 2 === 1;
  }

  return false;
}

export function validateDelivery(input: DeliveryInput, state: InningsState): void {
  if (state.matchStatus === 'COMPLETED' || state.matchStatus === 'ABANDONED') {
    throw new AppError('Cannot record a delivery after match completion', {
      statusCode: 409,
      code: 'MATCH_ALREADY_COMPLETED',
    });
  }

  if (state.status === 'COMPLETED') {
    throw new AppError('Cannot record a delivery in a completed innings', {
      statusCode: 409,
      code: 'INNINGS_ALREADY_COMPLETED',
    });
  }

  if (!Number.isInteger(input.batRuns) || input.batRuns < 0 || input.batRuns > 6) {
    throw new AppError('batRuns must be an integer between 0 and 6', {
      statusCode: 400,
      code: 'INVALID_DELIVERY',
    });
  }

  const extraType: BallExtraType = input.extraType ?? 'NONE';
  const extraRuns = input.extraRuns ?? 0;

  if (!Number.isInteger(extraRuns) || extraRuns < 0 || extraRuns > 10) {
    throw new AppError('extraRuns must be an integer between 0 and 10', {
      statusCode: 400,
      code: 'INVALID_DELIVERY',
    });
  }

  if (extraType === 'WIDE' && input.batRuns > 0) {
    throw new AppError('A wide delivery cannot include runs scored off the bat', {
      statusCode: 400,
      code: 'INVALID_DELIVERY',
    });
  }

  if (extraType === 'WIDE' && extraRuns < 1) {
    throw new AppError('A wide delivery must include at least 1 extra run', {
      statusCode: 400,
      code: 'INVALID_DELIVERY',
    });
  }

  if (extraType === 'NO_BALL' && extraRuns < 1) {
    throw new AppError('A no-ball delivery must include at least 1 extra run', {
      statusCode: 400,
      code: 'INVALID_DELIVERY',
    });
  }

  if ((extraType === 'BYE' || extraType === 'LEG_BYE') && input.batRuns > 0) {
    throw new AppError('Bye and leg-bye deliveries cannot include bat runs', {
      statusCode: 400,
      code: 'INVALID_DELIVERY',
    });
  }

  if (extraType === 'NONE' && extraRuns > 0) {
    throw new AppError('Extra runs require a non-NONE extraType', {
      statusCode: 400,
      code: 'INVALID_DELIVERY',
    });
  }

  if (input.batterId === input.nonStrikerId) {
    throw new AppError('Striker and non-striker must be different players', {
      statusCode: 400,
      code: 'INVALID_DELIVERY',
    });
  }

  const dismissedSet = new Set(state.dismissedPlayerIds);
  if (dismissedSet.has(input.batterId)) {
    throw new AppError('A dismissed batter cannot face a delivery', {
      statusCode: 409,
      code: 'BATTER_ALREADY_DISMISSED',
    });
  }
  if (dismissedSet.has(input.nonStrikerId)) {
    throw new AppError('A dismissed batter cannot remain at the crease', {
      statusCode: 409,
      code: 'BATTER_ALREADY_DISMISSED',
    });
  }

  if (input.isWicket) {
    if (!input.wicketType || !WICKETS_REQUIRING_OUT_PLAYER.has(input.wicketType)) {
      throw new AppError('A wicket delivery must specify a valid wicketType', {
        statusCode: 400,
        code: 'INVALID_DELIVERY',
      });
    }

    const outPlayerId = input.dismissedPlayerId ?? input.batterId;
    if (outPlayerId !== input.batterId && outPlayerId !== input.nonStrikerId) {
      throw new AppError('Dismissed player must be one of the two batters at the crease', {
        statusCode: 400,
        code: 'INVALID_DELIVERY',
      });
    }

    if (dismissedSet.has(outPlayerId)) {
      throw new AppError('The same player cannot be dismissed twice', {
        statusCode: 409,
        code: 'BATTER_ALREADY_DISMISSED',
      });
    }

    // On a no-ball, only run-out, obstructing the field, or retired out can dismiss a batter.
    if (
      extraType === 'NO_BALL' &&
      input.wicketType !== 'RUN_OUT' &&
      input.wicketType !== 'OBSTRUCTING_FIELD' &&
      input.wicketType !== 'RETIRED_OUT'
    ) {
      throw new AppError(`Wicket type ${input.wicketType} is not allowed on a no-ball`, {
        statusCode: 400,
        code: 'INVALID_DELIVERY',
      });
    }
  }
}

export function formatDismissalText(
  wicketType: WicketType | null,
  bowlerName: string,
  fielderName: string | null,
): string {
  if (!wicketType) {
    return 'out';
  }
  switch (wicketType) {
    case 'BOWLED':
      return `b ${bowlerName}`;
    case 'CAUGHT':
      return fielderName ? `c ${fielderName} b ${bowlerName}` : `c & b ${bowlerName}`;
    case 'LBW':
      return `lbw b ${bowlerName}`;
    case 'STUMPED':
      return fielderName ? `st ${fielderName} b ${bowlerName}` : `st b ${bowlerName}`;
    case 'HIT_WICKET':
      return `hit wicket b ${bowlerName}`;
    case 'RUN_OUT':
      return fielderName ? `run out (${fielderName})` : 'run out';
    case 'RETIRED_HURT':
      return 'retired hurt';
    case 'RETIRED_OUT':
      return 'retired out';
    case 'OBSTRUCTING_FIELD':
      return 'obstructing the field';
  }
}
