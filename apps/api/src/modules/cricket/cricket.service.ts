import type {
  InningsScorecard,
  MatchBallsResponse,
  MatchDetail,
  MatchListItem,
  MatchListResponse,
} from '@krikbuzz/shared';
import { prisma } from '../../infrastructure/prisma.js';
import { AppError } from '../../utils/AppError.js';
import { computeInningsScorecard, computeRunRate, formatOvers } from './cricket.engine.js';
import { cricketEventBus } from './cricket.events.js';
import { enqueueCommentaryJob } from '../ai/commentary/commentary.queue.js';
import { generateInningsSummaryAsync } from '../ai/summaries/innings-summary.service.js';
import { invalidateLeaderboardCache } from '../leaderboard/leaderboard.service.js';
import { predictionEventBus } from '../predictions/predictions.events.js';
import {
  recordBallTransaction,
  toBallCalcRecord,
  toBallHistoryItem,
  toCycleSummary,
  toPlayerSummary,
  toTeamSummary,
  type CommittedBallOutcome,
} from './cricket.repository.js';
import type { DeliveryInput } from './cricket.types.js';

export async function recordBall(
  matchId: string,
  delivery: DeliveryInput,
  options: { nextBatterId?: string | null; nextBowlerId?: string | null; rng?: () => number } = {},
): Promise<CommittedBallOutcome> {
  // 1. Commit ball, sequence allocation, and innings state atomically first.
  const outcome = await recordBallTransaction(matchId, delivery, options);

  // 2. Emit internal event strictly AFTER DB commit; listener errors never roll back persisted state.
  cricketEventBus.emitBallCreated({
    type: 'ball.created',
    matchId: outcome.matchId,
    cycleId: outcome.cycleId,
    seq: outcome.seq,
    ball: outcome.ball,
    ballHistory: outcome.ballHistory,
    scorecard: outcome.scorecard,
  });

  // 3. Emit post-commit prediction lifecycle events & invalidate cached leaderboards.
  if (outcome.predictionLocked) {
    predictionEventBus.emit({
      type: 'prediction.locked',
      matchId: outcome.matchId,
      cycleId: outcome.cycleId,
      innings: outcome.predictionLocked.inningsNumber,
      over: outcome.predictionLocked.over,
    });
  }

  if (outcome.predictionScored) {
    await invalidateLeaderboardCache(outcome.matchId, outcome.cycleId);
    predictionEventBus.emit({
      type: 'prediction.over_scored',
      matchId: outcome.matchId,
      cycleId: outcome.cycleId,
      innings: outcome.predictionScored.inningsNumber,
      over: outcome.predictionScored.over,
      actualRuns: outcome.predictionScored.actualRuns,
      actualBucket: outcome.predictionScored.actualBucket,
    });
    predictionEventBus.emit({
      type: 'leaderboard.updated',
      matchId: outcome.matchId,
      cycleId: outcome.cycleId,
    });
  }

  // 4. Fire-and-forget async AI commentary enqueue (NEVER blocks ball persistence or WS delivery).
  void enqueueCommentaryJob({
    ballId: outcome.ball.id,
    matchId: outcome.matchId,
    cycleId: outcome.cycleId,
    ballSeq: outcome.seq,
  });

  // 5. Fire-and-forget optional AI innings summary on innings completion.
  if (outcome.isInningsComplete) {
    void generateInningsSummaryAsync(outcome.ball.inningsId).catch(() => {
      // Isolated: never affects completed innings state.
    });
  }

  return outcome;
}

export async function listMatches(): Promise<MatchListResponse> {
  const matches = await prisma.match.findMany({
    include: {
      teamA: true,
      teamB: true,
      cycles: {
        orderBy: { cycleNumber: 'desc' },
        take: 1,
      },
    },
    orderBy: [{ status: 'asc' }, { updatedAt: 'desc' }],
  });

  const items: MatchListItem[] = [];

  for (const match of matches) {
    const activeCycle =
      match.cycles.find((c) => c.cycleNumber === match.activeCycleNumber) ??
      (await prisma.matchCycle.findUnique({
        where: {
          matchId_cycleNumber: {
            matchId: match.id,
            cycleNumber: match.activeCycleNumber,
          },
        },
      }));

    const inningsRows = activeCycle
      ? await prisma.innings.findMany({
          where: { cycleId: activeCycle.id },
          include: { battingTeam: true },
          orderBy: { inningsNumber: 'asc' },
        })
      : [];

    const currentInningsRow =
      inningsRows.find((i) => i.inningsNumber === match.currentInnings) ??
      inningsRows[inningsRows.length - 1] ??
      null;

    items.push({
      id: match.id,
      title: match.title,
      venue: match.venue,
      matchType: match.matchType,
      maxOvers: match.maxOvers,
      status: match.status,
      currentInnings: match.currentInnings,
      activeCycleNumber: match.activeCycleNumber,
      lastBallSeq: match.lastBallSeq,
      teamA: toTeamSummary(match.teamA),
      teamB: toTeamSummary(match.teamB),
      currentCycle: activeCycle ? toCycleSummary(activeCycle) : null,
      score: currentInningsRow
        ? {
            runs: currentInningsRow.totalRuns,
            wickets: currentInningsRow.totalWickets,
            legalBalls: currentInningsRow.legalBalls,
            overs: formatOvers(currentInningsRow.legalBalls),
            runRate: computeRunRate(currentInningsRow.totalRuns, currentInningsRow.legalBalls),
            battingTeamShortName: currentInningsRow.battingTeam.shortName,
          }
        : null,
      inningsSummaries: inningsRows.map((i) => ({
        inningsNumber: i.inningsNumber,
        battingTeamShortName: i.battingTeam.shortName,
        runs: i.totalRuns,
        wickets: i.totalWickets,
        overs: formatOvers(i.legalBalls),
      })),
      resultSummary: match.resultSummary,
      startedAt: match.startedAt ? match.startedAt.toISOString() : null,
      endedAt: match.endedAt ? match.endedAt.toISOString() : null,
    });
  }

  // Always surface `demo` first when present for convenient discovery.
  items.sort((a, b) => (a.id === 'demo' ? -1 : b.id === 'demo' ? 1 : 0));

  return { matches: items };
}

export async function getMatchDetails(
  matchId: string,
  simulatorRunning = false,
): Promise<MatchDetail> {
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

  const activeCycle = await prisma.matchCycle.findUnique({
    where: {
      matchId_cycleNumber: {
        matchId: match.id,
        cycleNumber: match.activeCycleNumber,
      },
    },
  });

  const teamMap = new Map([
    [match.teamA.id, match.teamA],
    [match.teamB.id, match.teamB],
  ]);

  const inningsRows = activeCycle
    ? await prisma.innings.findMany({
        where: { cycleId: activeCycle.id },
        orderBy: { inningsNumber: 'asc' },
      })
    : [];

  const inningsScorecards: InningsScorecard[] = [];
  let firstInningsRuns: number | null = null;

  for (const inn of inningsRows) {
    const balls = await prisma.ball.findMany({
      where: { inningsId: inn.id },
      orderBy: { seq: 'asc' },
    });

    const battingTeam = teamMap.get(inn.battingTeamId);
    const bowlingTeam = teamMap.get(inn.bowlingTeamId);
    if (!battingTeam || !bowlingTeam) {
      continue;
    }

    const target =
      inn.inningsNumber === 2 && firstInningsRuns !== null ? firstInningsRuns + 1 : null;

    const scorecard = computeInningsScorecard({
      inningsId: inn.id,
      inningsNumber: inn.inningsNumber,
      status: inn.status,
      battingTeam: toTeamSummary(battingTeam),
      bowlingTeam: toTeamSummary(bowlingTeam),
      battingPlayers: battingTeam.players.map(toPlayerSummary),
      bowlingPlayers: bowlingTeam.players.map(toPlayerSummary),
      balls: balls.map(toBallCalcRecord),
      maxOvers: match.maxOvers,
      target,
      currentStrikerId: inn.strikerId,
      currentNonStrikerId: inn.nonStrikerId,
      currentBowlerId: inn.currentBowlerId,
    });

    if (inn.inningsNumber === 1) {
      firstInningsRuns = scorecard.totalRuns;
    }

    inningsScorecards.push(scorecard);
  }

  const currentScorecard =
    inningsScorecards.find((s) => s.inningsNumber === match.currentInnings) ??
    inningsScorecards[inningsScorecards.length - 1] ??
    null;

  const recentBallRows = activeCycle
    ? await prisma.ball.findMany({
        where: { cycleId: activeCycle.id },
        include: {
          innings: { select: { inningsNumber: true } },
          batter: { select: { id: true, name: true } },
          nonStriker: { select: { id: true, name: true } },
          bowler: { select: { id: true, name: true } },
          dismissedPlayer: { select: { id: true, name: true } },
          fielder: { select: { id: true, name: true } },
        },
        orderBy: { seq: 'desc' },
        take: 18,
      })
    : [];

  const currentBatter =
    currentScorecard?.batters.find((b) => b.playerId === currentScorecard.currentStrikerId) ?? null;
  const nonStriker =
    currentScorecard?.batters.find((b) => b.playerId === currentScorecard.currentNonStrikerId) ??
    null;
  const currentBowler =
    currentScorecard?.bowlers.find((b) => b.playerId === currentScorecard.currentBowlerId) ?? null;

  return {
    id: match.id,
    title: match.title,
    venue: match.venue,
    matchType: match.matchType,
    maxOvers: match.maxOvers,
    status: match.status,
    currentInnings: match.currentInnings,
    activeCycleNumber: match.activeCycleNumber,
    lastBallSeq: match.lastBallSeq,
    resultSummary: match.resultSummary,
    startedAt: match.startedAt ? match.startedAt.toISOString() : null,
    endedAt: match.endedAt ? match.endedAt.toISOString() : null,
    teamA: toTeamSummary(match.teamA),
    teamB: toTeamSummary(match.teamB),
    currentCycle: activeCycle ? toCycleSummary(activeCycle) : null,
    battingTeam: currentScorecard?.battingTeam ?? null,
    bowlingTeam: currentScorecard?.bowlingTeam ?? null,
    currentBatter,
    nonStriker,
    currentBowler,
    target: currentScorecard?.target ?? null,
    currentScorecard,
    inningsScorecards,
    recentBalls: recentBallRows.reverse().map(toBallHistoryItem),
    simulatorRunning,
  };
}

export async function getMatchBalls(
  matchId: string,
  since: number,
  limit: number,
): Promise<MatchBallsResponse> {
  const match = await prisma.match.findUnique({
    where: { id: matchId },
    select: { id: true, lastBallSeq: true },
  });

  if (!match) {
    throw new AppError(`Match not found: ${matchId}`, {
      statusCode: 404,
      code: 'MATCH_NOT_FOUND',
    });
  }

  const rows = await prisma.ball.findMany({
    where: {
      matchId: match.id,
      seq: { gt: since },
    },
    include: {
      innings: { select: { inningsNumber: true } },
      batter: { select: { id: true, name: true } },
      nonStriker: { select: { id: true, name: true } },
      bowler: { select: { id: true, name: true } },
      dismissedPlayer: { select: { id: true, name: true } },
      fielder: { select: { id: true, name: true } },
    },
    orderBy: { seq: 'asc' },
    take: limit + 1,
  });

  const hasMore = rows.length > limit;
  const trimmed = hasMore ? rows.slice(0, limit) : rows;

  return {
    matchId: match.id,
    since,
    lastSeq: match.lastBallSeq,
    hasMore,
    balls: trimmed.map(toBallHistoryItem),
  };
}
