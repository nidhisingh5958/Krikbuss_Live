import type { BallExtraType, WicketType } from '@krikbuzz/shared';
import type { DeliveryInput } from '../cricket/cricket.types.js';
import type { DeliveryGenerationContext, Rng, SimulationProfile } from './simulator.types.js';

/**
 * Deterministic seedable PRNG (Mulberry32) so tests can reproduce exact scoring scenarios.
 */
export function createSeededRng(seed: number): Rng {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function profileModifiers(profile: SimulationProfile): {
  boundaryScale: number;
  wicketScale: number;
  dotScale: number;
} {
  switch (profile) {
    case 'high_scoring':
      return { boundaryScale: 1.28, wicketScale: 0.78, dotScale: 0.8 };
    case 'bowling_friendly':
      return { boundaryScale: 0.78, wicketScale: 1.28, dotScale: 1.2 };
    case 'balanced':
      return { boundaryScale: 1.0, wicketScale: 1.0, dotScale: 1.0 };
  }
}

function pickWeighted<T>(items: Array<{ value: T; weight: number }>, rng: Rng): T {
  const total = items.reduce((sum, item) => sum + Math.max(0, item.weight), 0);
  if (total <= 0) {
    return items[0]!.value;
  }
  let cursor = rng() * total;
  for (const item of items) {
    cursor -= Math.max(0, item.weight);
    if (cursor <= 0) {
      return item.value;
    }
  }
  return items[items.length - 1]!.value;
}

function buildCommentary(params: {
  batterName: string;
  bowlerName: string;
  batRuns: number;
  extraRuns: number;
  extraType: BallExtraType;
  isWicket: boolean;
  wicketType: WicketType | null;
  fielderName: string | null;
}): string {
  const {
    batterName,
    bowlerName,
    batRuns,
    extraRuns,
    extraType,
    isWicket,
    wicketType,
    fielderName,
  } = params;

  if (isWicket) {
    switch (wicketType) {
      case 'BOWLED':
        return `WICKET! ${bowlerName} castles ${batterName}! Timber!`;
      case 'CAUGHT':
        return fielderName
          ? `WICKET! ${batterName} skies it and ${fielderName} takes the catch off ${bowlerName}.`
          : `WICKET! Caught and bowled! ${bowlerName} grabs a sharp return catch.`;
      case 'LBW':
        return `WICKET! ${bowlerName} traps ${batterName} right in front — LBW!`;
      case 'RUN_OUT':
        return fielderName
          ? `WICKET! Direct hit by ${fielderName}! ${batterName} is run out.`
          : `WICKET! Mix-up in the middle and ${batterName} is run out.`;
      case 'STUMPED':
        return fielderName
          ? `WICKET! ${batterName} steps out and ${fielderName} whips the bails off!`
          : `WICKET! Stumped off ${bowlerName}!`;
      case 'HIT_WICKET':
        return `WICKET! Unlucky for ${batterName} — disturbs the stumps, hit wicket.`;
      default:
        return `WICKET! ${batterName} departs.`;
    }
  }

  if (extraType === 'WIDE') {
    return extraRuns > 1
      ? `Wide down leg, ${extraRuns} wides taken.`
      : `Wide ball from ${bowlerName}.`;
  }
  if (extraType === 'NO_BALL') {
    return batRuns > 0
      ? `No-ball! ${batterName} punishes the free hit chance for ${batRuns}.`
      : `No-ball from ${bowlerName}! Extra run added.`;
  }
  if (extraType === 'BYE') {
    return `${extraRuns} bye${extraRuns === 1 ? '' : 's'} — keeper beaten cleanly.`;
  }
  if (extraType === 'LEG_BYE') {
    return `${extraRuns} leg-bye${extraRuns === 1 ? '' : 's'} off the pads.`;
  }

  switch (batRuns) {
    case 0:
      return `${bowlerName} keeps it tight — dot ball to ${batterName}.`;
    case 1:
      return `${batterName} works it into the gap for a quick single.`;
    case 2:
      return `Good running between the wickets — ${batterName} takes two.`;
    case 3:
      return `Placed well into the deep! ${batterName} comes back for three.`;
    case 4:
      return `FOUR! ${batterName} finds the fence off ${bowlerName}.`;
    case 6:
      return `SIX! ${batterName} sends ${bowlerName} sailing into the stands!`;
    default:
      return `${batRuns} run${batRuns === 1 ? '' : 's'} taken.`;
  }
}

export function generateRealisticDelivery(ctx: DeliveryGenerationContext): DeliveryInput {
  const { rng, batter, bowler, fieldingTeamPlayers, overNumber, maxOvers, wicketsRemaining } = ctx;
  const mods = profileModifiers(ctx.profile);

  // Skill differential centered around 0 (-0.5 .. +0.5).
  const skillEdge = Math.max(
    -0.5,
    Math.min(0.5, (batter.battingRating - bowler.bowlingRating) / 100),
  );

  const isPowerplay = overNumber < Math.min(6, Math.ceil(maxOvers * 0.3));
  const isDeathOvers =
    overNumber >= Math.max(0, maxOvers - Math.min(5, Math.ceil(maxOvers * 0.25)));

  // Pressure boost when chasing a steep required run rate.
  const rrrPressure =
    ctx.inningsNumber === 2 && ctx.requiredRunRate !== null
      ? Math.max(0, Math.min(1, (ctx.requiredRunRate - 8) / 8))
      : 0;

  // Slightly more cautious batting when tail is exposed (<= 3 wickets left).
  const tailFactor = wicketsRemaining <= 3 ? 0.72 : 1.0;

  const boundaryBoost =
    mods.boundaryScale *
    (1 + skillEdge * 0.65) *
    (isPowerplay ? 1.15 : isDeathOvers ? 1.38 : 0.96) *
    (1 + rrrPressure * 0.35) *
    tailFactor;

  const wicketBoost =
    mods.wicketScale *
    (1 - skillEdge * 0.6) *
    (isDeathOvers ? 1.35 : isPowerplay ? 1.08 : 0.92) *
    (1 + rrrPressure * 0.4) *
    (wicketsRemaining <= 3 ? 1.2 : 1.0);

  type Outcome =
    | 'DOT'
    | 'SINGLE'
    | 'TWO'
    | 'THREE'
    | 'FOUR'
    | 'SIX'
    | 'WIDE'
    | 'NO_BALL'
    | 'BYE'
    | 'LEG_BYE'
    | 'WICKET';

  const outcome = pickWeighted<Outcome>(
    [
      { value: 'DOT', weight: 32 * mods.dotScale * (1 - skillEdge * 0.35) },
      { value: 'SINGLE', weight: 34 },
      { value: 'TWO', weight: 8.5 },
      { value: 'THREE', weight: 0.9 },
      { value: 'FOUR', weight: 11.2 * boundaryBoost },
      { value: 'SIX', weight: 5.2 * boundaryBoost },
      { value: 'WIDE', weight: 3.1 },
      { value: 'NO_BALL', weight: 0.9 },
      { value: 'BYE', weight: 0.8 },
      { value: 'LEG_BYE', weight: 1.5 },
      { value: 'WICKET', weight: 5.0 * wicketBoost },
    ],
    rng,
  );

  let batRuns = 0;
  let extraRuns = 0;
  let extraType: BallExtraType = 'NONE';
  let isWicket = false;
  let wicketType: WicketType | null = null;
  let dismissedPlayerId: string | null = null;
  let fielderId: string | null = null;
  let fielderName: string | null = null;
  let crossedOnRunOut = false;

  const pickFielder = (preferKeeper = false) => {
    const candidates = preferKeeper
      ? fieldingTeamPlayers.filter((p) => p.role === 'WICKET_KEEPER')
      : fieldingTeamPlayers.filter((p) => p.id !== bowler.id);
    const pool = candidates.length > 0 ? candidates : fieldingTeamPlayers;
    if (pool.length === 0) return null;
    return pool[Math.floor(rng() * pool.length)] ?? null;
  };

  switch (outcome) {
    case 'DOT':
      batRuns = 0;
      break;
    case 'SINGLE':
      batRuns = 1;
      break;
    case 'TWO':
      batRuns = 2;
      break;
    case 'THREE':
      batRuns = 3;
      break;
    case 'FOUR':
      batRuns = 4;
      break;
    case 'SIX':
      batRuns = 6;
      break;
    case 'WIDE':
      extraType = 'WIDE';
      extraRuns = rng() < 0.08 ? 2 : 1;
      break;
    case 'NO_BALL':
      extraType = 'NO_BALL';
      extraRuns = 1;
      batRuns = pickWeighted(
        [
          { value: 0, weight: 35 },
          { value: 1, weight: 25 },
          { value: 2, weight: 10 },
          { value: 4, weight: 20 },
          { value: 6, weight: 10 },
        ],
        rng,
      );
      break;
    case 'BYE':
      extraType = 'BYE';
      extraRuns = rng() < 0.25 ? 2 : 1;
      break;
    case 'LEG_BYE':
      extraType = 'LEG_BYE';
      extraRuns = rng() < 0.2 ? 2 : 1;
      break;
    case 'WICKET': {
      isWicket = true;
      wicketType = pickWeighted<WicketType>(
        [
          { value: 'CAUGHT', weight: 52 },
          { value: 'BOWLED', weight: 20 },
          { value: 'LBW', weight: 14 },
          { value: 'RUN_OUT', weight: 8 },
          { value: 'STUMPED', weight: 4.5 },
          { value: 'HIT_WICKET', weight: 1.5 },
        ],
        rng,
      );

      if (wicketType === 'RUN_OUT') {
        dismissedPlayerId = rng() < 0.65 ? batter.id : ctx.nonStriker.id;
        crossedOnRunOut = rng() < 0.35;
        const fielder = pickFielder(false);
        fielderId = fielder?.id ?? null;
        fielderName = fielder?.name ?? null;
      } else {
        dismissedPlayerId = batter.id;
        if (wicketType === 'CAUGHT') {
          const fielder = pickFielder(false);
          fielderId = fielder?.id ?? null;
          fielderName = fielder?.name ?? null;
        } else if (wicketType === 'STUMPED') {
          const keeper = pickFielder(true);
          fielderId = keeper?.id ?? null;
          fielderName = keeper?.name ?? null;
        }
      }
      break;
    }
  }

  const commentary = buildCommentary({
    batterName: batter.name,
    bowlerName: bowler.name,
    batRuns,
    extraRuns,
    extraType,
    isWicket,
    wicketType,
    fielderName,
  });

  return {
    batterId: batter.id,
    nonStrikerId: ctx.nonStriker.id,
    bowlerId: bowler.id,
    batRuns,
    extraRuns,
    extraType,
    isWicket,
    wicketType,
    dismissedPlayerId,
    fielderId,
    crossedOnRunOut,
    commentary,
  };
}
