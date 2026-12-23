import { MatchStatus } from '@prisma/client';
import { prisma } from '../../infrastructure/prisma.js';
import { AppError } from '../../utils/AppError.js';
import { computeRequiredRunRate, maxLegalBallsForOvers } from '../cricket/cricket.rules.js';
import { selectNextBowler, selectOpeningBatters } from '../cricket/cricket.engine.js';
import {
  startNextMatchCycleTransaction,
  startSecondInningsTransaction,
  toPlayerSummary,
  type CommittedBallOutcome,
} from '../cricket/cricket.repository.js';
import { recordBall } from '../cricket/cricket.service.js';
import { generateRealisticDelivery } from './simulator.generator.js';
import type { Rng, SimulationProfile } from './simulator.types.js';

export interface SimulationStepResult {
  outcome?: CommittedBallOutcome;
  transitioned?: 'SECOND_INNINGS_STARTED' | 'NEW_CYCLE_STARTED';
  matchStatus: MatchStatus;
  cycleId: string | null;
  cycleNumber: number;
  seq: number;
}

/**
 * Executes one deterministic/probabilistic simulation step for a match.
 * Handles:
 * - Resuming seamlessly from persisted DB state after restarts
 * - Transitioning from INNINGS_BREAK into Innings 2
 * - Cycling `demo` into a fresh MatchCycle after completion (preserving all historical data)
 * - Refusing to generate deliveries on non-demo COMPLETED matches
 */
export async function executeSimulationStep(params: {
  matchId: string;
  profile: SimulationProfile;
  rng?: Rng;
  autoCycleOnComplete?: boolean;
}): Promise<SimulationStepResult> {
  const { matchId, profile, rng = Math.random, autoCycleOnComplete = matchId === 'demo' } = params;

  const match = await prisma.match.findUnique({
    where: { id: matchId },
    include: {
      teamA: { include: { players: { orderBy: { battingOrder: 'asc' } } } },
      teamB: { include: { players: { orderBy: { battingOrder: 'asc' } } } },
    },
  });

  if (!match) {
    throw new AppError(`Match not found: ${matchId}`, {
      statusCode: 404,
      code: 'MATCH_NOT_FOUND',
    });
  }

  // If previous cycle finished and this is the infinite demo match, start a fresh cycle.
  if (match.status === MatchStatus.COMPLETED) {
    if (!autoCycleOnComplete) {
      throw new AppError('Match has completed and cannot accept further deliveries', {
        statusCode: 409,
        code: 'MATCH_ALREADY_COMPLETED',
      });
    }

    const newCycle = await startNextMatchCycleTransaction(match.id);
    return {
      transitioned: 'NEW_CYCLE_STARTED',
      matchStatus: MatchStatus.LIVE,
      cycleId: newCycle.id,
      cycleNumber: newCycle.cycleNumber,
      seq: match.lastBallSeq,
    };
  }

  // If in innings break, transition into innings 2 cleanly before bowling next delivery.
  if (match.status === MatchStatus.INNINGS_BREAK) {
    await startSecondInningsTransaction(match.id);
    const updatedCycle = await prisma.matchCycle.findUnique({
      where: {
        matchId_cycleNumber: {
          matchId: match.id,
          cycleNumber: match.activeCycleNumber,
        },
      },
    });
    return {
      transitioned: 'SECOND_INNINGS_STARTED',
      matchStatus: MatchStatus.LIVE,
      cycleId: updatedCycle?.id ?? null,
      cycleNumber: match.activeCycleNumber,
      seq: match.lastBallSeq,
    };
  }

  if (match.status === MatchStatus.ABANDONED) {
    throw new AppError('Abandoned match cannot be simulated', {
      statusCode: 409,
      code: 'MATCH_ABANDONED',
    });
  }

  const cycle = await prisma.matchCycle.findUnique({
    where: {
      matchId_cycleNumber: {
        matchId: match.id,
        cycleNumber: match.activeCycleNumber,
      },
    },
  });

  if (!cycle) {
    throw new AppError('Active match cycle not found', {
      statusCode: 409,
      code: 'CYCLE_NOT_FOUND',
    });
  }

  const inningsList = await prisma.innings.findMany({
    where: { cycleId: cycle.id },
    orderBy: { inningsNumber: 'asc' },
  });

  const currentInnings = inningsList.find((inn) => inn.inningsNumber === match.currentInnings);
  if (!currentInnings) {
    throw new AppError('Current innings not found', {
      statusCode: 409,
      code: 'INNINGS_NOT_FOUND',
    });
  }

  const teamMap = new Map([
    [match.teamA.id, match.teamA],
    [match.teamB.id, match.teamB],
  ]);

  const battingTeam = teamMap.get(currentInnings.battingTeamId);
  const bowlingTeam = teamMap.get(currentInnings.bowlingTeamId);
  if (!battingTeam || !bowlingTeam) {
    throw new Error('Match team references are missing');
  }

  const battingPlayers = battingTeam.players.map(toPlayerSummary);
  const bowlingPlayers = bowlingTeam.players.map(toPlayerSummary);

  const inningsBalls = await prisma.ball.findMany({
    where: { inningsId: currentInnings.id },
    select: {
      bowlerId: true,
      isLegal: true,
      isWicket: true,
      dismissedPlayerId: true,
      wicketType: true,
    },
  });

  const dismissedSet = new Set(
    inningsBalls
      .filter((b) => b.isWicket && b.dismissedPlayerId && b.wicketType !== 'RETIRED_HURT')
      .map((b) => b.dismissedPlayerId as string),
  );

  // Restore crease players from DB; fallback to ordered available batters if uninitialized.
  let striker = battingPlayers.find(
    (p) => p.id === currentInnings.strikerId && !dismissedSet.has(p.id),
  );
  let nonStriker = battingPlayers.find(
    (p) => p.id === currentInnings.nonStrikerId && !dismissedSet.has(p.id) && p.id !== striker?.id,
  );

  if (!striker || !nonStriker) {
    const available = battingPlayers.filter((p) => !dismissedSet.has(p.id));
    if (available.length < 2) {
      throw new AppError('Insufficient batters remaining to continue innings', {
        statusCode: 409,
        code: 'INNINGS_ALREADY_COMPLETED',
      });
    }
    const [o1, o2] = selectOpeningBatters(available);
    striker = striker ?? o1;
    nonStriker = nonStriker ?? (o2.id === striker.id ? o1 : o2);
  }

  let bowler = bowlingPlayers.find((p) => p.id === currentInnings.currentBowlerId);
  if (!bowler) {
    const bowlerBalls = new Map<string, number>();
    for (const b of inningsBalls) {
      if (b.isLegal) {
        bowlerBalls.set(b.bowlerId, (bowlerBalls.get(b.bowlerId) ?? 0) + 1);
      }
    }
    bowler = selectNextBowler({
      bowlingPlayers,
      lastBowlerId: currentInnings.lastBowlerId,
      bowlerLegalBalls: bowlerBalls,
      maxOversPerBowler: Math.max(1, Math.ceil(match.maxOvers / 5)),
      rng,
    });
  }

  const firstInnings = inningsList.find((inn) => inn.inningsNumber === 1);
  const target =
    currentInnings.inningsNumber === 2 && firstInnings ? firstInnings.totalRuns + 1 : null;
  const remainingRuns = target !== null ? Math.max(0, target - currentInnings.totalRuns) : null;
  const remainingLegalBalls =
    target !== null
      ? Math.max(0, maxLegalBallsForOvers(match.maxOvers) - currentInnings.legalBalls)
      : null;
  const requiredRunRate =
    remainingRuns !== null && remainingLegalBalls !== null
      ? computeRequiredRunRate(remainingRuns, remainingLegalBalls)
      : null;

  const wicketsRemaining = Math.max(1, battingPlayers.length - 1 - currentInnings.totalWickets);
  const overNumber = Math.floor(currentInnings.legalBalls / 6);

  const delivery = generateRealisticDelivery({
    batter: { id: striker.id, name: striker.name, battingRating: striker.battingRating },
    nonStriker: { id: nonStriker.id, name: nonStriker.name },
    bowler: { id: bowler.id, name: bowler.name, bowlingRating: bowler.bowlingRating },
    fieldingTeamPlayers: bowlingPlayers.map((p) => ({ id: p.id, name: p.name, role: p.role })),
    inningsNumber: currentInnings.inningsNumber,
    overNumber,
    maxOvers: match.maxOvers,
    wicketsRemaining,
    requiredRunRate,
    profile,
    rng,
  });

  const outcome = await recordBall(match.id, delivery, { rng });

  return {
    outcome,
    matchStatus: outcome.matchStatus,
    cycleId: outcome.cycleId,
    cycleNumber: outcome.cycleNumber,
    seq: outcome.seq,
  };
}
