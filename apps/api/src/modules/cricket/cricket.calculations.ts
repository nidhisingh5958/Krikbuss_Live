import type {
  BattingScorecardLine,
  BowlingFiguresLine,
  ExtrasBreakdown,
  FallOfWicket,
  InningsScorecard,
  TeamSummary,
} from '@krikbuzz/shared';
import {
  BALLS_PER_OVER,
  batterFacesBall,
  bowlerConcedesRuns,
  computeEconomy,
  computeRequiredRunRate,
  computeRunRate,
  computeStrikeRate,
  formatDismissalText,
  formatOvers,
  isBowlerWicket,
  maxLegalBallsForOvers,
} from './cricket.rules.js';
import type {
  BallRecordForCalc,
  MatchResultEvaluation,
  ScorecardCalculationInput,
} from './cricket.types.js';

export function computeExtrasBreakdown(balls: BallRecordForCalc[]): ExtrasBreakdown {
  let wides = 0;
  let noBalls = 0;
  let byes = 0;
  let legByes = 0;
  let penalties = 0;

  for (const ball of balls) {
    switch (ball.extraType) {
      case 'WIDE':
        wides += ball.extraRuns;
        break;
      case 'NO_BALL':
        noBalls += ball.extraRuns;
        break;
      case 'BYE':
        byes += ball.extraRuns;
        break;
      case 'LEG_BYE':
        legByes += ball.extraRuns;
        break;
      case 'PENALTY':
        penalties += ball.extraRuns;
        break;
      case 'NONE':
        break;
    }
  }

  return {
    wides,
    noBalls,
    byes,
    legByes,
    penalties,
    total: wides + noBalls + byes + legByes + penalties,
  };
}

export function computeInningsScorecard(input: ScorecardCalculationInput): InningsScorecard {
  const sortedBalls = [...input.balls].sort((a, b) => a.seq - b.seq);
  const battingMap = new Map(input.battingPlayers.map((p) => [p.id, p]));
  const bowlingMap = new Map(input.bowlingPlayers.map((p) => [p.id, p]));

  let totalRuns = 0;
  let totalWickets = 0;
  let legalBalls = 0;

  const batterStats = new Map<
    string,
    {
      runs: number;
      balls: number;
      fours: number;
      sixes: number;
      isOut: boolean;
      dismissalText: string | null;
    }
  >();

  const bowlerStats = new Map<
    string,
    {
      legalBalls: number;
      runsConceded: number;
      wickets: number;
      wides: number;
      noBalls: number;
      maidens: number;
    }
  >();

  // Track bowler runs & legal deliveries per over number for accurate maiden calculation.
  const overBowlerRuns = new Map<string, { bowlerId: string; legalBalls: number; runs: number }>();

  const fallOfWickets: FallOfWicket[] = [];

  for (const ball of sortedBalls) {
    totalRuns += ball.totalRuns;
    if (ball.isLegal) {
      legalBalls += 1;
    }

    // Batter stats
    const bStat = batterStats.get(ball.batterId) ?? {
      runs: 0,
      balls: 0,
      fours: 0,
      sixes: 0,
      isOut: false,
      dismissalText: null,
    };
    bStat.runs += ball.batRuns;
    if (batterFacesBall(ball.extraType)) {
      bStat.balls += 1;
    }
    if (ball.batRuns === 4) {
      bStat.fours += 1;
    }
    if (ball.batRuns === 6) {
      bStat.sixes += 1;
    }
    batterStats.set(ball.batterId, bStat);

    // Ensure non-striker appears once they have reached the crease.
    if (ball.nonStrikerId && !batterStats.has(ball.nonStrikerId)) {
      batterStats.set(ball.nonStrikerId, {
        runs: 0,
        balls: 0,
        fours: 0,
        sixes: 0,
        isOut: false,
        dismissalText: null,
      });
    }

    // Bowler stats
    const bwStat = bowlerStats.get(ball.bowlerId) ?? {
      legalBalls: 0,
      runsConceded: 0,
      wickets: 0,
      wides: 0,
      noBalls: 0,
      maidens: 0,
    };
    const conceded = bowlerConcedesRuns(ball.extraType, ball.batRuns, ball.extraRuns);
    bwStat.runsConceded += conceded;
    if (ball.isLegal) {
      bwStat.legalBalls += 1;
    }
    if (ball.extraType === 'WIDE') {
      bwStat.wides += ball.extraRuns;
    }
    if (ball.extraType === 'NO_BALL') {
      bwStat.noBalls += 1;
    }
    if (ball.isWicket && isBowlerWicket(ball.wicketType)) {
      bwStat.wickets += 1;
    }
    bowlerStats.set(ball.bowlerId, bwStat);

    const overKey = `${ball.overNumber}:${ball.bowlerId}`;
    const overTrack = overBowlerRuns.get(overKey) ?? {
      bowlerId: ball.bowlerId,
      legalBalls: 0,
      runs: 0,
    };
    if (ball.isLegal) {
      overTrack.legalBalls += 1;
    }
    overTrack.runs += conceded;
    overBowlerRuns.set(overKey, overTrack);

    // Wicket & fall-of-wicket tracking (RETIRED_HURT does NOT count as a team wicket).
    if (ball.isWicket) {
      const countsAsWicket = ball.wicketType !== 'RETIRED_HURT';
      if (countsAsWicket) {
        totalWickets += 1;
      }
      const outId = ball.dismissedPlayerId ?? ball.batterId;
      const outStat = batterStats.get(outId) ?? {
        runs: 0,
        balls: 0,
        fours: 0,
        sixes: 0,
        isOut: false,
        dismissalText: null,
      };
      const bowlerName = bowlingMap.get(ball.bowlerId)?.name ?? 'Bowler';
      const fielderName = ball.fielderId ? (bowlingMap.get(ball.fielderId)?.name ?? null) : null;
      if (countsAsWicket) {
        outStat.isOut = true;
      }
      outStat.dismissalText = formatDismissalText(ball.wicketType, bowlerName, fielderName);
      batterStats.set(outId, outStat);

      if (countsAsWicket) {
        fallOfWickets.push({
          wicketNumber: totalWickets,
          score: totalRuns,
          overs: formatOvers(legalBalls),
          playerId: outId,
          playerName: battingMap.get(outId)?.name ?? 'Batter',
          seq: ball.seq,
        });
      }
    }
  }

  // Finalize maidens (completed 6-legal-ball overs with 0 runs conceded by the bowler).
  for (const track of overBowlerRuns.values()) {
    if (track.legalBalls === BALLS_PER_OVER && track.runs === 0) {
      const stat = bowlerStats.get(track.bowlerId);
      if (stat) {
        stat.maidens += 1;
      }
    }
  }

  // Ensure current crease batters appear even before facing a ball.
  for (const id of [input.currentStrikerId, input.currentNonStrikerId]) {
    if (id && !batterStats.has(id)) {
      batterStats.set(id, {
        runs: 0,
        balls: 0,
        fours: 0,
        sixes: 0,
        isOut: false,
        dismissalText: null,
      });
    }
  }

  const batters: BattingScorecardLine[] = [...batterStats.entries()]
    .map(([playerId, stat]) => {
      const player = battingMap.get(playerId);
      const isAtCrease =
        input.status !== 'COMPLETED' &&
        (playerId === input.currentStrikerId || playerId === input.currentNonStrikerId);
      return {
        playerId,
        name: player?.name ?? 'Unknown Batter',
        role: player?.role ?? 'BATTER',
        battingOrder: player?.battingOrder ?? 99,
        runs: stat.runs,
        balls: stat.balls,
        fours: stat.fours,
        sixes: stat.sixes,
        strikeRate: computeStrikeRate(stat.runs, stat.balls),
        isOut: stat.isOut,
        isOnStrike: input.status !== 'COMPLETED' && playerId === input.currentStrikerId,
        isAtCrease,
        dismissalText: stat.isOut ? stat.dismissalText : isAtCrease ? 'not out' : null,
      };
    })
    .sort((a, b) => a.battingOrder - b.battingOrder);

  // Include current bowler even before bowling first ball.
  if (input.currentBowlerId && !bowlerStats.has(input.currentBowlerId)) {
    bowlerStats.set(input.currentBowlerId, {
      legalBalls: 0,
      runsConceded: 0,
      wickets: 0,
      wides: 0,
      noBalls: 0,
      maidens: 0,
    });
  }

  const bowlers: BowlingFiguresLine[] = [...bowlerStats.entries()]
    .map(([playerId, stat]) => {
      const player = bowlingMap.get(playerId);
      return {
        playerId,
        name: player?.name ?? 'Unknown Bowler',
        role: player?.role ?? 'BOWLER',
        legalBalls: stat.legalBalls,
        overs: formatOvers(stat.legalBalls),
        maidens: stat.maidens,
        runsConceded: stat.runsConceded,
        wickets: stat.wickets,
        economy: computeEconomy(stat.runsConceded, stat.legalBalls),
        wides: stat.wides,
        noBalls: stat.noBalls,
        isCurrentBowler: input.status !== 'COMPLETED' && playerId === input.currentBowlerId,
      };
    })
    .sort((a, b) => b.wickets - a.wickets || a.economy - b.economy);

  const extras = computeExtrasBreakdown(sortedBalls);
  const maxLegalBalls = maxLegalBallsForOvers(input.maxOvers);
  const remainingLegalBalls =
    input.target !== null ? Math.max(0, maxLegalBalls - legalBalls) : null;
  const remainingRuns = input.target !== null ? Math.max(0, input.target - totalRuns) : null;
  const requiredRunRate =
    input.target !== null && remainingRuns !== null && remainingLegalBalls !== null
      ? computeRequiredRunRate(remainingRuns, remainingLegalBalls)
      : null;

  return {
    inningsId: input.inningsId,
    inningsNumber: input.inningsNumber,
    status: input.status,
    battingTeam: input.battingTeam,
    bowlingTeam: input.bowlingTeam,
    totalRuns,
    totalWickets,
    legalBalls,
    overs: formatOvers(legalBalls),
    currentRunRate: computeRunRate(totalRuns, legalBalls),
    target: input.target,
    remainingRuns,
    remainingLegalBalls,
    requiredRunRate,
    extras,
    batters,
    bowlers,
    fallOfWickets,
    currentStrikerId: input.currentStrikerId,
    currentNonStrikerId: input.currentNonStrikerId,
    currentBowlerId: input.currentBowlerId,
  };
}

export function evaluateMatchResult(params: {
  teamBattingFirst: TeamSummary;
  teamBattingSecond: TeamSummary;
  firstInningsRuns: number;
  secondInningsRuns: number;
  secondInningsWickets: number;
  totalPlayersPerTeam: number;
}): MatchResultEvaluation {
  const {
    teamBattingFirst,
    teamBattingSecond,
    firstInningsRuns,
    secondInningsRuns,
    secondInningsWickets,
    totalPlayersPerTeam,
  } = params;

  if (secondInningsRuns > firstInningsRuns) {
    const wicketsRemaining = Math.max(1, totalPlayersPerTeam - 1 - secondInningsWickets);
    return {
      status: 'COMPLETED',
      winnerTeamId: teamBattingSecond.id,
      isTie: false,
      resultSummary: `${teamBattingSecond.name} won by ${wicketsRemaining} ${wicketsRemaining === 1 ? 'wicket' : 'wickets'}`,
    };
  }

  if (firstInningsRuns > secondInningsRuns) {
    const margin = firstInningsRuns - secondInningsRuns;
    return {
      status: 'COMPLETED',
      winnerTeamId: teamBattingFirst.id,
      isTie: false,
      resultSummary: `${teamBattingFirst.name} won by ${margin} ${margin === 1 ? 'run' : 'runs'}`,
    };
  }

  return {
    status: 'COMPLETED',
    winnerTeamId: null,
    isTie: true,
    resultSummary: 'Match tied',
  };
}
