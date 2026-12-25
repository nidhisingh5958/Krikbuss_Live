import {
  InningsStatus,
  MatchCycleStatus,
  MatchStatus,
  Prisma,
  type Ball as PrismaBall,
} from '@prisma/client';
import type {
  Ball,
  BallHistoryItem,
  InningsScorecard,
  MatchCycleSummary,
  PlayerSummary,
  TeamSummary,
} from '@krikbuzz/shared';
import { prisma } from '../../infrastructure/prisma.js';
import { AppError } from '../../utils/AppError.js';
import { createPendingCommentaryTx } from '../ai/commentary/commentary.service.js';
import { lockPredictionsForOverTx } from '../predictions/predictions.locking.js';
import {
  cancelUnstartedPredictionsTx,
  scoreCompletedOverTx,
} from '../predictions/predictions.scoring.js';
import type { LockOverResult, OverScoringResult } from '../predictions/predictions.types.js';
import {
  computeInningsScorecard,
  evaluateMatchResult,
  selectNextBatter,
  selectNextBowler,
  selectOpeningBatters,
} from './cricket.engine.js';
import { applyDelivery } from './cricket.scoring.js';
import type { BallRecordForCalc, DeliveryInput, InningsState } from './cricket.types.js';

export function toTeamSummary(team: {
  id: string;
  name: string;
  shortName: string;
  country: string;
  logoUrl: string | null;
}): TeamSummary {
  return {
    id: team.id,
    name: team.name,
    shortName: team.shortName,
    country: team.country,
    logoUrl: team.logoUrl,
  };
}

export function toPlayerSummary(player: {
  id: string;
  name: string;
  teamId: string;
  role: PlayerSummary['role'];
  battingStyle: string | null;
  bowlingStyle: string | null;
  battingRating: number;
  bowlingRating: number;
  battingOrder: number;
}): PlayerSummary {
  return {
    id: player.id,
    name: player.name,
    teamId: player.teamId,
    role: player.role,
    battingStyle: player.battingStyle,
    bowlingStyle: player.bowlingStyle,
    battingRating: player.battingRating,
    bowlingRating: player.bowlingRating,
    battingOrder: player.battingOrder,
  };
}

export function toCycleSummary(cycle: {
  id: string;
  matchId: string;
  cycleNumber: number;
  status: MatchCycleSummary['status'];
  currentInnings: number;
  winnerTeamId: string | null;
  resultSummary: string | null;
  startedAt: Date;
  endedAt: Date | null;
}): MatchCycleSummary {
  return {
    id: cycle.id,
    matchId: cycle.matchId,
    cycleNumber: cycle.cycleNumber,
    status: cycle.status,
    currentInnings: cycle.currentInnings,
    winnerTeamId: cycle.winnerTeamId,
    resultSummary: cycle.resultSummary,
    startedAt: cycle.startedAt.toISOString(),
    endedAt: cycle.endedAt ? cycle.endedAt.toISOString() : null,
  };
}

export function toBallDto(ball: PrismaBall): Ball {
  return {
    id: ball.id,
    matchId: ball.matchId,
    cycleId: ball.cycleId,
    inningsId: ball.inningsId,
    seq: ball.seq,
    overNumber: ball.overNumber,
    ballNumber: ball.ballNumber,
    deliveryNumber: ball.deliveryNumber,
    batterId: ball.batterId,
    nonStrikerId: ball.nonStrikerId,
    bowlerId: ball.bowlerId,
    runs: ball.runs,
    extras: ball.extras,
    batRuns: ball.batRuns,
    extraRuns: ball.extraRuns,
    totalRuns: ball.totalRuns,
    extraType: ball.extraType,
    isLegal: ball.isLegal,
    isWicket: ball.isWicket,
    wicketType: ball.wicketType,
    dismissedPlayerId: ball.dismissedPlayerId,
    fielderId: ball.fielderId,
    commentary: ball.commentary,
    createdAt: ball.createdAt.toISOString(),
  };
}

export function toBallCalcRecord(ball: PrismaBall): BallRecordForCalc {
  return {
    id: ball.id,
    seq: ball.seq,
    overNumber: ball.overNumber,
    ballNumber: ball.ballNumber,
    deliveryNumber: ball.deliveryNumber,
    batterId: ball.batterId,
    nonStrikerId: ball.nonStrikerId,
    bowlerId: ball.bowlerId,
    batRuns: ball.batRuns,
    extraRuns: ball.extraRuns,
    totalRuns: ball.totalRuns,
    extraType: ball.extraType,
    isLegal: ball.isLegal,
    isWicket: ball.isWicket,
    wicketType: ball.wicketType,
    dismissedPlayerId: ball.dismissedPlayerId,
    fielderId: ball.fielderId,
  };
}

export function toBallHistoryItem(ball: {
  id: string;
  matchId: string;
  cycleId: string | null;
  inningsId: string;
  innings: { inningsNumber: number };
  seq: number;
  overNumber: number;
  ballNumber: number;
  deliveryNumber: number;
  batter: { id: string; name: string };
  nonStriker: { id: string; name: string } | null;
  bowler: { id: string; name: string };
  batRuns: number;
  extraRuns: number;
  totalRuns: number;
  extraType: Ball['extraType'];
  isLegal: boolean;
  isWicket: boolean;
  wicketType: Ball['wicketType'];
  dismissedPlayer: { id: string; name: string } | null;
  fielder: { id: string; name: string } | null;
  commentary: string | null;
  createdAt: Date;
}): BallHistoryItem {
  return {
    id: ball.id,
    matchId: ball.matchId,
    cycleId: ball.cycleId,
    inningsId: ball.inningsId,
    inningsNumber: ball.innings.inningsNumber,
    seq: ball.seq,
    overNumber: ball.overNumber,
    ballNumber: ball.ballNumber,
    deliveryNumber: ball.deliveryNumber,
    batter: ball.batter,
    nonStriker: ball.nonStriker,
    bowler: ball.bowler,
    batRuns: ball.batRuns,
    extraRuns: ball.extraRuns,
    totalRuns: ball.totalRuns,
    extraType: ball.extraType,
    isLegal: ball.isLegal,
    isWicket: ball.isWicket,
    wicketType: ball.wicketType,
    dismissedPlayer: ball.dismissedPlayer,
    fielder: ball.fielder,
    commentary: ball.commentary,
    createdAt: ball.createdAt.toISOString(),
  };
}

export interface CommittedBallOutcome {
  matchId: string;
  cycleId: string;
  cycleNumber: number;
  seq: number;
  matchStatus: MatchStatus;
  ball: Ball;
  ballHistory: BallHistoryItem;
  scorecard: InningsScorecard;
  isOverComplete: boolean;
  isInningsComplete: boolean;
  isMatchComplete: boolean;
  predictionLocked: LockOverResult | null;
  predictionScored: OverScoringResult | null;
}

export async function recordBallTransaction(
  matchId: string,
  delivery: DeliveryInput,
  options: { nextBatterId?: string | null; nextBowlerId?: string | null; rng?: () => number } = {},
): Promise<CommittedBallOutcome> {
  return prisma.$transaction(
    async (tx) => {
      // Row-level lock on match guarantees strictly sequential, gap-free, duplicate-free `seq`
      // allocation even under concurrent writes.
      const lockedRows = await tx.$queryRaw<
        Array<{ id: string; active_cycle_number: number; last_ball_seq: number }>
      >(
        Prisma.sql`SELECT id, active_cycle_number, last_ball_seq FROM matches WHERE id = ${matchId} FOR UPDATE`,
      );

      if (lockedRows.length === 0) {
        throw new AppError(`Match not found: ${matchId}`, {
          statusCode: 404,
          code: 'MATCH_NOT_FOUND',
        });
      }

      const match = await tx.match.findUniqueOrThrow({
        where: { id: matchId },
        include: {
          teamA: { include: { players: { orderBy: { battingOrder: 'asc' } } } },
          teamB: { include: { players: { orderBy: { battingOrder: 'asc' } } } },
        },
      });

      if (match.status === MatchStatus.COMPLETED || match.status === MatchStatus.ABANDONED) {
        throw new AppError('Cannot record a delivery after match completion', {
          statusCode: 409,
          code: 'MATCH_ALREADY_COMPLETED',
        });
      }

      const cycle = await tx.matchCycle.findUnique({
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

      const inningsList = await tx.innings.findMany({
        where: { cycleId: cycle.id },
        orderBy: { inningsNumber: 'asc' },
      });

      const currentInnings = inningsList.find((inn) => inn.inningsNumber === cycle.currentInnings);
      if (!currentInnings) {
        throw new AppError('Current innings record not found', {
          statusCode: 409,
          code: 'INNINGS_NOT_FOUND',
        });
      }

      const inningsBalls = await tx.ball.findMany({
        where: { inningsId: currentInnings.id },
        orderBy: { seq: 'asc' },
      });

      const teamMap = new Map([
        [match.teamA.id, match.teamA],
        [match.teamB.id, match.teamB],
      ]);
      const battingTeamRecord = teamMap.get(currentInnings.battingTeamId);
      const bowlingTeamRecord = teamMap.get(currentInnings.bowlingTeamId);
      if (!battingTeamRecord || !bowlingTeamRecord) {
        throw new Error('Match team references are inconsistent');
      }

      const battingPlayers = battingTeamRecord.players.map(toPlayerSummary);
      const bowlingPlayers = bowlingTeamRecord.players.map(toPlayerSummary);

      const dismissedPlayerIds = inningsBalls
        .filter((b) => b.isWicket && b.dismissedPlayerId && b.wicketType !== 'RETIRED_HURT')
        .map((b) => b.dismissedPlayerId as string);

      const currentOverNumber = Math.floor(currentInnings.legalBalls / 6);
      const currentOverDeliveries = inningsBalls.filter(
        (b) => b.overNumber === currentOverNumber,
      ).length;

      const firstInnings = inningsList.find((inn) => inn.inningsNumber === 1);
      const target =
        currentInnings.inningsNumber === 2 && firstInnings ? firstInnings.totalRuns + 1 : null;

      const inningsState: InningsState = {
        inningsId: currentInnings.id,
        matchId: match.id,
        cycleId: cycle.id,
        inningsNumber: currentInnings.inningsNumber,
        matchType: match.matchType,
        maxOvers: match.maxOvers,
        totalPlayersPerTeam: battingPlayers.length,
        totalRuns: currentInnings.totalRuns,
        totalWickets: currentInnings.totalWickets,
        legalBalls: currentInnings.legalBalls,
        extras: currentInnings.extras,
        currentOverDeliveries,
        strikerId: delivery.batterId,
        nonStrikerId: delivery.nonStrikerId,
        currentBowlerId: delivery.bowlerId,
        lastBowlerId: currentInnings.lastBowlerId,
        dismissedPlayerIds,
        target,
        status: currentInnings.status,
        matchStatus: match.status,
      };

      // Resolve incoming batter if a wicket falls and caller didn't explicitly supply one.
      let incomingBatterId = options.nextBatterId ?? null;
      if (delivery.isWicket && delivery.wicketType !== 'RETIRED_HURT' && !incomingBatterId) {
        const outId = delivery.dismissedPlayerId ?? delivery.batterId;
        const dismissedAfter = new Set([...dismissedPlayerIds, outId]);
        const activeAfter = new Set(
          [delivery.batterId, delivery.nonStrikerId].filter((id) => id !== outId),
        );
        incomingBatterId =
          selectNextBatter(battingPlayers, dismissedAfter, activeAfter)?.id ?? null;
      }

      const applied = applyDelivery(inningsState, delivery, incomingBatterId);
      const nextSeq = match.lastBallSeq + 1;

      const createdBall = await tx.ball.create({
        data: {
          matchId: match.id,
          cycleId: cycle.id,
          inningsId: currentInnings.id,
          seq: nextSeq,
          overNumber: applied.overNumber,
          ballNumber: applied.ballNumber,
          deliveryNumber: applied.deliveryNumber,
          batterId: delivery.batterId,
          nonStrikerId: delivery.nonStrikerId,
          bowlerId: delivery.bowlerId,
          runs: applied.batRuns,
          extras: applied.extraRuns,
          batRuns: applied.batRuns,
          extraRuns: applied.extraRuns,
          totalRuns: applied.totalRuns,
          extraType: applied.extraType,
          isLegal: applied.isLegal,
          isWicket: applied.isWicket,
          wicketType: applied.wicketType,
          dismissedPlayerId: applied.dismissedPlayerId,
          fielderId: applied.fielderId,
          commentary: applied.commentary,
        },
        include: {
          innings: { select: { inningsNumber: true } },
          batter: { select: { id: true, name: true } },
          nonStriker: { select: { id: true, name: true } },
          bowler: { select: { id: true, name: true } },
          dismissedPlayer: { select: { id: true, name: true } },
          fielder: { select: { id: true, name: true } },
        },
      });

      // Choose next bowler at end of over (never consecutive overs in limited overs).
      let nextBowlerId = delivery.bowlerId;
      if (applied.isOverComplete && !applied.isInningsComplete) {
        if (options.nextBowlerId) {
          nextBowlerId = options.nextBowlerId;
        } else {
          const bowlerBalls = new Map<string, number>();
          for (const b of inningsBalls) {
            if (b.isLegal) {
              bowlerBalls.set(b.bowlerId, (bowlerBalls.get(b.bowlerId) ?? 0) + 1);
            }
          }
          if (applied.isLegal) {
            bowlerBalls.set(delivery.bowlerId, (bowlerBalls.get(delivery.bowlerId) ?? 0) + 1);
          }
          const maxOversPerBowler = Math.max(1, Math.ceil(match.maxOvers / 5));
          nextBowlerId = selectNextBowler({
            bowlingPlayers,
            lastBowlerId: delivery.bowlerId,
            bowlerLegalBalls: bowlerBalls,
            maxOversPerBowler,
            rng: options.rng,
          }).id;
        }
      }

      await tx.innings.update({
        where: { id: currentInnings.id },
        data: {
          totalRuns: applied.nextTotalRuns,
          totalWickets: applied.nextTotalWickets,
          legalBalls: applied.nextLegalBalls,
          extras: applied.nextExtras,
          strikerId: applied.nextStrikerId,
          nonStrikerId: applied.nextNonStrikerId,
          currentBowlerId: applied.isInningsComplete ? null : nextBowlerId,
          lastBowlerId: applied.nextLastBowlerId,
          status: applied.nextInningsStatus,
        },
      });

      let nextMatchStatus: MatchStatus = MatchStatus.LIVE;
      let nextCycleStatus: MatchCycleStatus = MatchCycleStatus.LIVE;
      let resultSummary: string | null = match.resultSummary;
      let winnerTeamId: string | null = cycle.winnerTeamId;
      let endedAt: Date | null = null;
      let isMatchComplete = false;

      if (applied.isInningsComplete && currentInnings.inningsNumber === 1) {
        nextMatchStatus = MatchStatus.INNINGS_BREAK;
        nextCycleStatus = MatchCycleStatus.INNINGS_BREAK;
      } else if (applied.isInningsComplete && currentInnings.inningsNumber === 2) {
        const teamBattingFirst = toTeamSummary(
          firstInnings?.battingTeamId === match.teamA.id ? match.teamA : match.teamB,
        );
        const teamBattingSecond = toTeamSummary(battingTeamRecord);
        const evaluation = evaluateMatchResult({
          teamBattingFirst,
          teamBattingSecond,
          firstInningsRuns: firstInnings?.totalRuns ?? 0,
          secondInningsRuns: applied.nextTotalRuns,
          secondInningsWickets: applied.nextTotalWickets,
          totalPlayersPerTeam: battingPlayers.length,
        });

        nextMatchStatus = MatchStatus.COMPLETED;
        nextCycleStatus = MatchCycleStatus.COMPLETED;
        resultSummary = evaluation.resultSummary;
        winnerTeamId = evaluation.winnerTeamId;
        endedAt = new Date();
        isMatchComplete = true;
      }

      await tx.match.update({
        where: { id: match.id },
        data: {
          lastBallSeq: nextSeq,
          status: nextMatchStatus,
          resultSummary,
          endedAt,
          startedAt: match.startedAt ?? new Date(),
        },
      });

      await tx.matchCycle.update({
        where: { id: cycle.id },
        data: {
          status: nextCycleStatus,
          resultSummary,
          winnerTeamId,
          endedAt,
        },
      });

      const updatedBalls = [...inningsBalls, createdBall].map(toBallCalcRecord);
      const scorecard = computeInningsScorecard({
        inningsId: currentInnings.id,
        inningsNumber: currentInnings.inningsNumber,
        status: applied.nextInningsStatus,
        battingTeam: toTeamSummary(battingTeamRecord),
        bowlingTeam: toTeamSummary(bowlingTeamRecord),
        battingPlayers,
        bowlingPlayers,
        balls: updatedBalls,
        maxOvers: match.maxOvers,
        target,
        currentStrikerId: applied.nextStrikerId,
        currentNonStrikerId: applied.nextNonStrikerId,
        currentBowlerId: applied.isInningsComplete ? null : nextBowlerId,
      });

      // Atomic prediction lifecycle hooks inside the same match-locked transaction.
      // Works even when delivery #1 is illegal (wide / no-ball).
      let predictionLocked: LockOverResult | null = null;
      if (applied.deliveryNumber === 1) {
        predictionLocked = await lockPredictionsForOverTx(tx, {
          inningsId: currentInnings.id,
          inningsNumber: currentInnings.inningsNumber,
          zeroIndexedOverNumber: applied.overNumber,
        });
      }

      let predictionScored: OverScoringResult | null = null;
      if (applied.isOverComplete) {
        predictionScored = await scoreCompletedOverTx(tx, {
          inningsId: currentInnings.id,
          inningsNumber: currentInnings.inningsNumber,
          zeroIndexedOverNumber: applied.overNumber,
        });
      }

      if (applied.isInningsComplete) {
        await cancelUnstartedPredictionsTx(tx, currentInnings.id);
      }

      // Transactional outbox: create durable PENDING commentary record with the ball.
      // Never blocks scoring or WebSocket ball delivery.
      await createPendingCommentaryTx(tx, {
        matchId: match.id,
        cycleId: cycle.id,
        inningsId: currentInnings.id,
        ballId: createdBall.id,
        ballSeq: nextSeq,
      });

      return {
        matchId: match.id,
        cycleId: cycle.id,
        cycleNumber: cycle.cycleNumber,
        seq: nextSeq,
        matchStatus: nextMatchStatus,
        ball: toBallDto(createdBall),
        ballHistory: toBallHistoryItem(createdBall),
        scorecard,
        isOverComplete: applied.isOverComplete,
        isInningsComplete: applied.isInningsComplete,
        isMatchComplete,
        predictionLocked,
        predictionScored,
      };
    },
    { maxWait: 5_000, timeout: 10_000 },
  );
}

/**
 * Transitions a match currently in INNINGS_BREAK into Innings 2 atomically.
 */
export async function startSecondInningsTransaction(matchId: string): Promise<void> {
  await prisma.$transaction(async (tx) => {
    await tx.$queryRaw(Prisma.sql`SELECT id FROM matches WHERE id = ${matchId} FOR UPDATE`);

    const match = await tx.match.findUniqueOrThrow({
      where: { id: matchId },
      include: {
        teamA: { include: { players: { orderBy: { battingOrder: 'asc' } } } },
        teamB: { include: { players: { orderBy: { battingOrder: 'asc' } } } },
      },
    });

    if (match.status !== MatchStatus.INNINGS_BREAK) {
      return;
    }

    const cycle = await tx.matchCycle.findUniqueOrThrow({
      where: {
        matchId_cycleNumber: {
          matchId: match.id,
          cycleNumber: match.activeCycleNumber,
        },
      },
    });

    const firstInnings = await tx.innings.findUniqueOrThrow({
      where: { cycleId_inningsNumber: { cycleId: cycle.id, inningsNumber: 1 } },
    });

    const battingTeam = firstInnings.battingTeamId === match.teamA.id ? match.teamB : match.teamA;
    const bowlingTeam = firstInnings.battingTeamId === match.teamA.id ? match.teamA : match.teamB;

    const [opener1, opener2] = selectOpeningBatters(battingTeam.players.map(toPlayerSummary));
    const openingBowler = selectNextBowler({
      bowlingPlayers: bowlingTeam.players.map(toPlayerSummary),
      lastBowlerId: null,
      bowlerLegalBalls: new Map(),
      maxOversPerBowler: Math.max(1, Math.ceil(match.maxOvers / 5)),
    });

    await tx.innings.upsert({
      where: { cycleId_inningsNumber: { cycleId: cycle.id, inningsNumber: 2 } },
      update: {},
      create: {
        matchId: match.id,
        cycleId: cycle.id,
        inningsNumber: 2,
        battingTeamId: battingTeam.id,
        bowlingTeamId: bowlingTeam.id,
        totalRuns: 0,
        totalWickets: 0,
        legalBalls: 0,
        extras: 0,
        strikerId: opener1.id,
        nonStrikerId: opener2.id,
        currentBowlerId: openingBowler.id,
        status: InningsStatus.IN_PROGRESS,
      },
    });

    await tx.matchCycle.update({
      where: { id: cycle.id },
      data: {
        currentInnings: 2,
        status: MatchCycleStatus.LIVE,
      },
    });

    await tx.match.update({
      where: { id: match.id },
      data: {
        currentInnings: 2,
        status: MatchStatus.LIVE,
      },
    });
  });
}

/**
 * Starts a brand-new MatchCycle for the permanent demo match without deleting ANY
 * historical balls, innings, or cycles. `lastBallSeq` continues monotonically forever.
 */
export async function startNextMatchCycleTransaction(matchId: string): Promise<MatchCycleSummary> {
  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw(Prisma.sql`SELECT id FROM matches WHERE id = ${matchId} FOR UPDATE`);

    const match = await tx.match.findUniqueOrThrow({
      where: { id: matchId },
      include: {
        teamA: { include: { players: { orderBy: { battingOrder: 'asc' } } } },
        teamB: { include: { players: { orderBy: { battingOrder: 'asc' } } } },
      },
    });

    const nextCycleNumber = match.activeCycleNumber + 1;

    // Alternate who bats first each cycle for variety.
    const battingTeam = nextCycleNumber % 2 === 1 ? match.teamA : match.teamB;
    const bowlingTeam = nextCycleNumber % 2 === 1 ? match.teamB : match.teamA;

    const [opener1, opener2] = selectOpeningBatters(battingTeam.players.map(toPlayerSummary));
    const openingBowler = selectNextBowler({
      bowlingPlayers: bowlingTeam.players.map(toPlayerSummary),
      lastBowlerId: null,
      bowlerLegalBalls: new Map(),
      maxOversPerBowler: Math.max(1, Math.ceil(match.maxOvers / 5)),
    });

    const cycle = await tx.matchCycle.create({
      data: {
        matchId: match.id,
        cycleNumber: nextCycleNumber,
        status: MatchCycleStatus.LIVE,
        currentInnings: 1,
        startedAt: new Date(),
      },
    });

    await tx.innings.create({
      data: {
        matchId: match.id,
        cycleId: cycle.id,
        inningsNumber: 1,
        battingTeamId: battingTeam.id,
        bowlingTeamId: bowlingTeam.id,
        totalRuns: 0,
        totalWickets: 0,
        legalBalls: 0,
        extras: 0,
        strikerId: opener1.id,
        nonStrikerId: opener2.id,
        currentBowlerId: openingBowler.id,
        status: InningsStatus.IN_PROGRESS,
      },
    });

    await tx.match.update({
      where: { id: match.id },
      data: {
        activeCycleNumber: nextCycleNumber,
        currentInnings: 1,
        status: MatchStatus.LIVE,
        resultSummary: null,
        startedAt: new Date(),
        endedAt: null,
      },
    });

    return toCycleSummary(cycle);
  });
}
