import type { InningsScorecard } from '@krikbuzz/shared';
import { prisma } from '../../../infrastructure/prisma.js';
import { AppError } from '../../../utils/AppError.js';
import { computeInningsScorecard } from '../../cricket/cricket.engine.js';
import {
  toBallCalcRecord,
  toPlayerSummary,
  toTeamSummary,
} from '../../cricket/cricket.repository.js';
import { getMatchLeaderboard } from '../../leaderboard/leaderboard.service.js';

export interface BuiltAskMatchContext {
  matchId: string;
  title: string;
  venue: string;
  matchType: string;
  maxOvers: number;
  status: string;
  resultSummary: string | null;
  cycleId: string | null;
  cycleNumber: number;
  isHistoricalCycle: boolean;
  teamA: string;
  teamB: string;
  currentInningsNumber: number;
  currentScorecard: InningsScorecard | null;
  inningsScorecards: InningsScorecard[];
  boundaries: {
    fours: number;
    sixes: number;
    total: number;
  };
  lastOverSummary: {
    inningsNumber: number;
    overNumber: number;
    totalRuns: number;
    wickets: number;
    deliveries: number;
    legalBalls: number;
    isComplete: boolean;
  } | null;
  topBatter: {
    name: string;
    team: string;
    runs: number;
    balls: number;
    fours: number;
    sixes: number;
  } | null;
  topBowler: {
    name: string;
    team: string;
    wickets: number;
    runsConceded: number;
    overs: string;
  } | null;
  leaderboard: Array<{
    rank: number;
    displayName: string;
    totalPoints: number;
    exactPredictions: number;
    totalPredictions: number;
  }> | null;
  totalBallsRecorded: number;
}

export async function buildAskMatchContext(params: {
  matchId: string;
  cycleId?: string;
  question: string;
}): Promise<BuiltAskMatchContext> {
  const match = await prisma.match.findUnique({
    where: { id: params.matchId },
    include: {
      teamA: { include: { players: { orderBy: { battingOrder: 'asc' } } } },
      teamB: { include: { players: { orderBy: { battingOrder: 'asc' } } } },
    },
  });

  if (!match) {
    throw new AppError(`Match not found: ${params.matchId}`, {
      statusCode: 404,
      code: 'MATCH_NOT_FOUND',
    });
  }

  const cycle = params.cycleId
    ? await prisma.matchCycle.findFirst({ where: { id: params.cycleId, matchId: match.id } })
    : await prisma.matchCycle.findUnique({
        where: {
          matchId_cycleNumber: {
            matchId: match.id,
            cycleNumber: match.activeCycleNumber,
          },
        },
      });

  if (params.cycleId && !cycle) {
    throw new AppError('Requested match cycle not found', {
      statusCode: 404,
      code: 'CYCLE_NOT_FOUND',
    });
  }

  const teamMap = new Map([
    [match.teamA.id, match.teamA],
    [match.teamB.id, match.teamB],
  ]);

  const inningsRows = cycle
    ? await prisma.innings.findMany({
        where: { cycleId: cycle.id },
        orderBy: { inningsNumber: 'asc' },
      })
    : [];

  const inningsScorecards: InningsScorecard[] = [];
  let firstInningsRuns: number | null = null;
  let totalFours = 0;
  let totalSixes = 0;
  let totalBallsRecorded = 0;
  let lastOverSummary: BuiltAskMatchContext['lastOverSummary'] = null;

  for (const inn of inningsRows) {
    const balls = await prisma.ball.findMany({
      where: { inningsId: inn.id },
      orderBy: { seq: 'asc' },
    });
    totalBallsRecorded += balls.length;

    for (const b of balls) {
      if (b.batRuns === 4) totalFours += 1;
      if (b.batRuns === 6) totalSixes += 1;
    }

    const battingTeam = teamMap.get(inn.battingTeamId);
    const bowlingTeam = teamMap.get(inn.bowlingTeamId);
    if (!battingTeam || !bowlingTeam) continue;

    const target =
      inn.inningsNumber === 2 && firstInningsRuns !== null ? firstInningsRuns + 1 : null;

    const sc = computeInningsScorecard({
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
      firstInningsRuns = sc.totalRuns;
    }
    inningsScorecards.push(sc);

    if (balls.length > 0 && inn.inningsNumber === (cycle?.currentInnings ?? match.currentInnings)) {
      const latestOverZeroIdx = balls[balls.length - 1]!.overNumber;
      const completedOverBalls = balls.filter((b) => b.overNumber === latestOverZeroIdx - 1);
      const currentOverBalls = balls.filter((b) => b.overNumber === latestOverZeroIdx);
      const currentOverLegal = currentOverBalls.filter((b) => b.isLegal).length;

      // Prefer the most recently completed over when the current over just started,
      // otherwise summarize the active over accurately.
      const chosen =
        currentOverLegal === 6 || completedOverBalls.length === 0
          ? currentOverBalls
          : completedOverBalls;
      const chosenZeroIdx = chosen[0]!.overNumber;
      const chosenLegal = chosen.filter((b) => b.isLegal).length;

      lastOverSummary = {
        inningsNumber: inn.inningsNumber,
        overNumber: chosenZeroIdx + 1,
        totalRuns: chosen.reduce((sum, b) => sum + b.totalRuns, 0),
        wickets: chosen.filter((b) => b.isWicket && b.wicketType !== 'RETIRED_HURT').length,
        deliveries: chosen.length,
        legalBalls: chosenLegal,
        isComplete: chosenLegal >= 6,
      };
    }
  }

  const currentInningsNumber = cycle?.currentInnings ?? match.currentInnings;
  const currentScorecard =
    inningsScorecards.find((s) => s.inningsNumber === currentInningsNumber) ??
    inningsScorecards[inningsScorecards.length - 1] ??
    null;

  // Deterministic top batter & top bowler across recorded innings in this cycle.
  let topBatter: BuiltAskMatchContext['topBatter'] = null;
  let topBowler: BuiltAskMatchContext['topBowler'] = null;
  for (const sc of inningsScorecards) {
    for (const batter of sc.batters) {
      if (!topBatter || batter.runs > topBatter.runs) {
        topBatter = {
          name: batter.name,
          team: sc.battingTeam.shortName,
          runs: batter.runs,
          balls: batter.balls,
          fours: batter.fours,
          sixes: batter.sixes,
        };
      }
    }
    for (const bowler of sc.bowlers) {
      if (
        !topBowler ||
        bowler.wickets > topBowler.wickets ||
        (bowler.wickets === topBowler.wickets && bowler.runsConceded < topBowler.runsConceded)
      ) {
        topBowler = {
          name: bowler.name,
          team: sc.bowlingTeam.shortName,
          wickets: bowler.wickets,
          runsConceded: bowler.runsConceded,
          overs: bowler.overs,
        };
      }
    }
  }

  // Only query prediction leaderboard when question mentions predictions or leaderboard.
  const qLower = params.question.toLowerCase();
  const needsLeaderboard =
    qLower.includes('leaderboard') ||
    qLower.includes('prediction') ||
    qLower.includes('ranking') ||
    qLower.includes('top fan') ||
    qLower.includes('points');

  let leaderboard: BuiltAskMatchContext['leaderboard'] = null;
  if (needsLeaderboard && cycle) {
    const lb = await getMatchLeaderboard({
      matchId: match.id,
      cycleId: cycle.id,
      limit: 5,
      offset: 0,
      currentUserId: null,
    });
    leaderboard = lb.entries.map((entry) => ({
      rank: entry.rank,
      displayName: entry.displayName,
      totalPoints: entry.totalPoints,
      exactPredictions: entry.exactPredictions,
      totalPredictions: entry.totalPredictions,
    }));
  }

  return {
    matchId: match.id,
    title: match.title,
    venue: match.venue,
    matchType: match.matchType,
    maxOvers: match.maxOvers,
    status: cycle?.status ?? match.status,
    resultSummary: cycle?.resultSummary ?? match.resultSummary,
    cycleId: cycle?.id ?? null,
    cycleNumber: cycle?.cycleNumber ?? match.activeCycleNumber,
    isHistoricalCycle: Boolean(
      params.cycleId && cycle && cycle.cycleNumber !== match.activeCycleNumber,
    ),
    teamA: match.teamA.name,
    teamB: match.teamB.name,
    currentInningsNumber,
    currentScorecard,
    inningsScorecards,
    boundaries: {
      fours: totalFours,
      sixes: totalSixes,
      total: totalFours + totalSixes,
    },
    lastOverSummary,
    topBatter,
    topBowler,
    leaderboard,
    totalBallsRecorded,
  };
}

export function serializeContextForPrompt(ctx: BuiltAskMatchContext): Record<string, unknown> {
  return {
    match: {
      id: ctx.matchId,
      title: ctx.title,
      venue: ctx.venue,
      type: ctx.matchType,
      maxOvers: ctx.maxOvers,
      status: ctx.status,
      resultSummary: ctx.resultSummary,
      cycleNumber: ctx.cycleNumber,
      isHistoricalCycle: ctx.isHistoricalCycle,
      teamA: ctx.teamA,
      teamB: ctx.teamB,
      totalBallsRecorded: ctx.totalBallsRecorded,
    },
    currentInnings: ctx.currentScorecard
      ? {
          inningsNumber: ctx.currentScorecard.inningsNumber,
          battingTeam: ctx.currentScorecard.battingTeam.name,
          bowlingTeam: ctx.currentScorecard.bowlingTeam.name,
          runs: ctx.currentScorecard.totalRuns,
          wickets: ctx.currentScorecard.totalWickets,
          overs: ctx.currentScorecard.overs,
          legalBalls: ctx.currentScorecard.legalBalls,
          currentRunRate: ctx.currentScorecard.currentRunRate,
          target: ctx.currentScorecard.target,
          remainingRuns: ctx.currentScorecard.remainingRuns,
          remainingLegalBalls: ctx.currentScorecard.remainingLegalBalls,
          requiredRunRate: ctx.currentScorecard.requiredRunRate,
          extras: ctx.currentScorecard.extras,
          striker:
            ctx.currentScorecard.batters.find(
              (b) => b.playerId === ctx.currentScorecard?.currentStrikerId,
            ) ?? null,
          nonStriker:
            ctx.currentScorecard.batters.find(
              (b) => b.playerId === ctx.currentScorecard?.currentNonStrikerId,
            ) ?? null,
          currentBowler:
            ctx.currentScorecard.bowlers.find(
              (b) => b.playerId === ctx.currentScorecard?.currentBowlerId,
            ) ?? null,
        }
      : null,
    inningsSummaries: ctx.inningsScorecards.map((sc) => ({
      inningsNumber: sc.inningsNumber,
      battingTeam: sc.battingTeam.name,
      runs: sc.totalRuns,
      wickets: sc.totalWickets,
      overs: sc.overs,
      currentRunRate: sc.currentRunRate,
      topBatters: [...sc.batters].sort((a, b) => b.runs - a.runs).slice(0, 5),
      bowlers: sc.bowlers.slice(0, 6),
    })),
    boundaries: ctx.boundaries,
    lastOverSummary: ctx.lastOverSummary,
    topBatter: ctx.topBatter,
    topBowler: ctx.topBowler,
    ...(ctx.leaderboard !== null ? { predictionLeaderboard: ctx.leaderboard } : {}),
  };
}
