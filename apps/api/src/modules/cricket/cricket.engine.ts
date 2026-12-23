import type { PlayerSummary } from '@krikbuzz/shared';
import { computeInningsScorecard, evaluateMatchResult } from './cricket.calculations.js';
import { applyDelivery } from './cricket.scoring.js';
import {
  BALLS_PER_OVER,
  computeEconomy,
  computeRunRate,
  computeRequiredRunRate,
  formatOvers,
  isBowlerWicket,
  isLegalExtra,
  validateDelivery,
} from './cricket.rules.js';

export function selectOpeningBatters(players: PlayerSummary[]): [PlayerSummary, PlayerSummary] {
  const ordered = [...players].sort((a, b) => a.battingOrder - b.battingOrder);
  const first = ordered[0];
  const second = ordered[1];
  if (!first || !second) {
    throw new Error('At least 2 players are required to open an innings');
  }
  return [first, second];
}

export function selectNextBatter(
  battingPlayers: PlayerSummary[],
  dismissedIds: ReadonlySet<string>,
  activeIds: ReadonlySet<string>,
): PlayerSummary | null {
  const ordered = [...battingPlayers].sort((a, b) => a.battingOrder - b.battingOrder);
  return (
    ordered.find((player) => !dismissedIds.has(player.id) && !activeIds.has(player.id)) ?? null
  );
}

export function selectNextBowler(params: {
  bowlingPlayers: PlayerSummary[];
  lastBowlerId: string | null;
  bowlerLegalBalls: Map<string, number>;
  maxOversPerBowler: number;
  rng?: () => number;
}): PlayerSummary {
  const { bowlingPlayers, lastBowlerId, bowlerLegalBalls, maxOversPerBowler, rng } = params;
  const maxBallsPerBowler = Math.max(1, maxOversPerBowler) * BALLS_PER_OVER;

  // Prefer specialist bowlers and all-rounders who have not bowled consecutive overs
  // and still have quota remaining.
  const eligible = bowlingPlayers.filter((player) => {
    if (player.id === lastBowlerId) {
      return false;
    }
    const bowled = bowlerLegalBalls.get(player.id) ?? 0;
    return bowled < maxBallsPerBowler;
  });

  const preferred = eligible
    .filter((p) => p.role === 'BOWLER' || p.role === 'ALL_ROUNDER')
    .sort((a, b) => b.bowlingRating - a.bowlingRating);

  const pool = preferred.length > 0 ? preferred : eligible;
  if (pool.length === 0) {
    // Fallback only if fewer than 2 players exist (e.g. minimal fixture).
    const fallback = bowlingPlayers.find((p) => p.id !== lastBowlerId) ?? bowlingPlayers[0];
    if (!fallback) {
      throw new Error('At least 1 bowler is required to bowl an over');
    }
    return fallback;
  }

  // Pick from top candidates with slight randomness so bowler rotation feels realistic.
  const topCandidates = pool.slice(0, Math.min(3, pool.length));
  const randomValue = rng ? rng() : 0;
  const index = Math.min(topCandidates.length - 1, Math.floor(randomValue * topCandidates.length));
  return topCandidates[index] ?? pool[0]!;
}

export {
  BALLS_PER_OVER,
  applyDelivery,
  computeEconomy,
  computeInningsScorecard,
  computeRequiredRunRate,
  computeRunRate,
  evaluateMatchResult,
  formatOvers,
  isBowlerWicket,
  isLegalExtra,
  validateDelivery,
};
