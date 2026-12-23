import type { PlayerSummary, TeamSummary } from '@krikbuzz/shared';
import { describe, expect, it } from 'vitest';
import {
  applyDelivery,
  computeInningsScorecard,
  computeRequiredRunRate,
  computeRunRate,
  evaluateMatchResult,
  formatOvers,
  isBowlerWicket,
  isLegalExtra,
  selectNextBowler,
} from '../modules/cricket/cricket.engine.js';
import type { BallRecordForCalc, InningsState } from '../modules/cricket/cricket.types.js';
import {
  createSeededRng,
  generateRealisticDelivery,
} from '../modules/simulator/simulator.generator.js';

const teamA: TeamSummary = {
  id: 't-a',
  name: 'Mumbai Strikers',
  shortName: 'MUM',
  country: 'India',
  logoUrl: null,
};
const teamB: TeamSummary = {
  id: 't-b',
  name: 'Sydney Comets',
  shortName: 'SYD',
  country: 'Australia',
  logoUrl: null,
};

const batters: PlayerSummary[] = [
  {
    id: 'b1',
    name: 'Opener 1',
    teamId: 't-a',
    role: 'BATTER',
    battingStyle: 'RHB',
    bowlingStyle: null,
    battingRating: 85,
    bowlingRating: 20,
    battingOrder: 1,
  },
  {
    id: 'b2',
    name: 'Opener 2',
    teamId: 't-a',
    role: 'BATTER',
    battingStyle: 'LHB',
    bowlingStyle: null,
    battingRating: 82,
    bowlingRating: 20,
    battingOrder: 2,
  },
  {
    id: 'b3',
    name: 'No 3',
    teamId: 't-a',
    role: 'BATTER',
    battingStyle: 'RHB',
    bowlingStyle: null,
    battingRating: 80,
    bowlingRating: 20,
    battingOrder: 3,
  },
];

const bowlers: PlayerSummary[] = [
  {
    id: 'bw1',
    name: 'Bowler 1',
    teamId: 't-b',
    role: 'BOWLER',
    battingStyle: 'RHB',
    bowlingStyle: 'Fast',
    battingRating: 30,
    bowlingRating: 86,
    battingOrder: 10,
  },
  {
    id: 'bw2',
    name: 'Bowler 2',
    teamId: 't-b',
    role: 'BOWLER',
    battingStyle: 'RHB',
    bowlingStyle: 'Spin',
    battingRating: 35,
    bowlingRating: 84,
    battingOrder: 11,
  },
];

function makeState(overrides: Partial<InningsState> = {}): InningsState {
  return {
    inningsId: 'inn-1',
    matchId: 'demo',
    cycleId: 'cyc-1',
    inningsNumber: 1,
    matchType: 'T20',
    maxOvers: 2,
    totalPlayersPerTeam: 3, // max 2 wickets for compact lifecycle tests
    totalRuns: 0,
    totalWickets: 0,
    legalBalls: 0,
    extras: 0,
    currentOverDeliveries: 0,
    strikerId: 'b1',
    nonStrikerId: 'b2',
    currentBowlerId: 'bw1',
    lastBowlerId: null,
    dismissedPlayerIds: [],
    target: null,
    status: 'IN_PROGRESS',
    matchStatus: 'LIVE',
    ...overrides,
  };
}

describe('Cricket Scoring Engine (pure rules & calculations)', () => {
  it('formats overs strictly from integer legal balls', () => {
    expect(formatOvers(0)).toBe('0.0');
    expect(formatOvers(6)).toBe('1.0');
    expect(formatOvers(10)).toBe('1.4');
    expect(formatOvers(12)).toBe('2.0');
    expect(formatOvers(17)).toBe('2.5');
  });

  it('classifies legal vs illegal extras and bowler wickets accurately', () => {
    expect(isLegalExtra('NONE')).toBe(true);
    expect(isLegalExtra('BYE')).toBe(true);
    expect(isLegalExtra('LEG_BYE')).toBe(true);
    expect(isLegalExtra('PENALTY')).toBe(true);
    expect(isLegalExtra('WIDE')).toBe(false);
    expect(isLegalExtra('NO_BALL')).toBe(false);

    expect(isBowlerWicket('BOWLED')).toBe(true);
    expect(isBowlerWicket('CAUGHT')).toBe(true);
    expect(isBowlerWicket('LBW')).toBe(true);
    expect(isBowlerWicket('STUMPED')).toBe(true);
    expect(isBowlerWicket('HIT_WICKET')).toBe(true);
    expect(isBowlerWicket('RUN_OUT')).toBe(false);
    expect(isBowlerWicket('RETIRED_OUT')).toBe(false);
    expect(isBowlerWicket('OBSTRUCTING_FIELD')).toBe(false);
  });

  it('handles dot, single, two, four, six and strike rotation properly', () => {
    const base = makeState();

    const dot = applyDelivery(base, {
      batterId: 'b1',
      nonStrikerId: 'b2',
      bowlerId: 'bw1',
      batRuns: 0,
    });
    expect(dot.isLegal).toBe(true);
    expect(dot.nextStrikerId).toBe('b1');
    expect(dot.nextTotalRuns).toBe(0);

    const single = applyDelivery(base, {
      batterId: 'b1',
      nonStrikerId: 'b2',
      bowlerId: 'bw1',
      batRuns: 1,
    });
    expect(single.nextStrikerId).toBe('b2');
    expect(single.nextNonStrikerId).toBe('b1');

    const two = applyDelivery(base, {
      batterId: 'b1',
      nonStrikerId: 'b2',
      bowlerId: 'bw1',
      batRuns: 2,
    });
    expect(two.nextStrikerId).toBe('b1');

    const four = applyDelivery(base, {
      batterId: 'b1',
      nonStrikerId: 'b2',
      bowlerId: 'bw1',
      batRuns: 4,
    });
    expect(four.nextStrikerId).toBe('b1');
    expect(four.totalRuns).toBe(4);

    const six = applyDelivery(base, {
      batterId: 'b1',
      nonStrikerId: 'b2',
      bowlerId: 'bw1',
      batRuns: 6,
    });
    expect(six.nextStrikerId).toBe('b1');
    expect(six.totalRuns).toBe(6);
  });

  it('handles wide, no-ball, no-ball with bat runs, bye, and leg-bye', () => {
    const base = makeState();

    const wide = applyDelivery(base, {
      batterId: 'b1',
      nonStrikerId: 'b2',
      bowlerId: 'bw1',
      batRuns: 0,
      extraType: 'WIDE',
      extraRuns: 1,
    });
    expect(wide.isLegal).toBe(false);
    expect(wide.nextLegalBalls).toBe(0);
    expect(wide.nextExtras).toBe(1);
    expect(wide.nextTotalRuns).toBe(1);
    expect(wide.nextStrikerId).toBe('b1');

    const nbWithBat = applyDelivery(base, {
      batterId: 'b1',
      nonStrikerId: 'b2',
      bowlerId: 'bw1',
      batRuns: 4,
      extraType: 'NO_BALL',
      extraRuns: 1,
    });
    expect(nbWithBat.isLegal).toBe(false);
    expect(nbWithBat.nextLegalBalls).toBe(0);
    expect(nbWithBat.batRuns).toBe(4);
    expect(nbWithBat.extraRuns).toBe(1);
    expect(nbWithBat.totalRuns).toBe(5);
    expect(nbWithBat.nextStrikerId).toBe('b1');

    const bye = applyDelivery(base, {
      batterId: 'b1',
      nonStrikerId: 'b2',
      bowlerId: 'bw1',
      batRuns: 0,
      extraType: 'BYE',
      extraRuns: 1,
    });
    expect(bye.isLegal).toBe(true);
    expect(bye.batRuns).toBe(0);
    expect(bye.extraRuns).toBe(1);
    expect(bye.nextStrikerId).toBe('b2');

    const legBye = applyDelivery(base, {
      batterId: 'b1',
      nonStrikerId: 'b2',
      bowlerId: 'bw1',
      batRuns: 0,
      extraType: 'LEG_BYE',
      extraRuns: 2,
    });
    expect(legBye.isLegal).toBe(true);
    expect(legBye.nextStrikerId).toBe('b1');
  });

  it('handles bowled, caught, run-out, incoming batter, and prevents double dismissal', () => {
    const base = makeState({ totalPlayersPerTeam: 4 });

    const bowled = applyDelivery(
      base,
      {
        batterId: 'b1',
        nonStrikerId: 'b2',
        bowlerId: 'bw1',
        batRuns: 0,
        isWicket: true,
        wicketType: 'BOWLED',
      },
      'b3',
    );
    expect(bowled.isBowlerWicket).toBe(true);
    expect(bowled.nextTotalWickets).toBe(1);
    expect(bowled.nextStrikerId).toBe('b3');
    expect(bowled.nextNonStrikerId).toBe('b2');

    const caught = applyDelivery(
      base,
      {
        batterId: 'b1',
        nonStrikerId: 'b2',
        bowlerId: 'bw1',
        batRuns: 0,
        isWicket: true,
        wicketType: 'CAUGHT',
        fielderId: 'bw2',
      },
      'b3',
    );
    expect(caught.isBowlerWicket).toBe(true);
    expect(caught.nextStrikerId).toBe('b3');

    const runOut = applyDelivery(
      base,
      {
        batterId: 'b1',
        nonStrikerId: 'b2',
        bowlerId: 'bw1',
        batRuns: 0,
        isWicket: true,
        wicketType: 'RUN_OUT',
        dismissedPlayerId: 'b2',
        fielderId: 'bw2',
        crossedOnRunOut: false,
      },
      'b3',
    );
    expect(runOut.isBowlerWicket).toBe(false);
    expect(runOut.nextStrikerId).toBe('b1');
    expect(runOut.nextNonStrikerId).toBe('b3');

    // Already dismissed player must be rejected.
    expect(() =>
      applyDelivery(makeState({ dismissedPlayerIds: ['b1'] }), {
        batterId: 'b1',
        nonStrikerId: 'b2',
        bowlerId: 'bw1',
        batRuns: 1,
      }),
    ).toThrow(/dismissed/i);
  });

  it('completes an over after 6 legal balls (ignoring wides) and rotates strike', () => {
    const ball5State = makeState({ legalBalls: 5, currentOverDeliveries: 5 });

    // Wide does not finish the over.
    const wide = applyDelivery(ball5State, {
      batterId: 'b1',
      nonStrikerId: 'b2',
      bowlerId: 'bw1',
      batRuns: 0,
      extraType: 'WIDE',
      extraRuns: 1,
    });
    expect(wide.isOverComplete).toBe(false);
    expect(wide.nextLegalBalls).toBe(5);
    expect(wide.nextStrikerId).toBe('b1');

    // Legal dot on ball 6 completes over and swaps strike.
    const lastBall = applyDelivery(ball5State, {
      batterId: 'b1',
      nonStrikerId: 'b2',
      bowlerId: 'bw1',
      batRuns: 0,
    });
    expect(lastBall.isOverComplete).toBe(true);
    expect(lastBall.nextLegalBalls).toBe(6);
    expect(lastBall.nextStrikerId).toBe('b2');
    expect(lastBall.nextNonStrikerId).toBe('b1');
    expect(lastBall.nextLastBowlerId).toBe('bw1');

    // Single on ball 6 swaps twice (back to b1).
    const singleLastBall = applyDelivery(ball5State, {
      batterId: 'b1',
      nonStrikerId: 'b2',
      bowlerId: 'bw1',
      batRuns: 1,
    });
    expect(singleLastBall.isOverComplete).toBe(true);
    expect(singleLastBall.nextStrikerId).toBe('b1');
  });

  it('handles innings completion (overs limit, all-out, target reached) and rejects post-completion balls', () => {
    const oversEnd = applyDelivery(makeState({ legalBalls: 11, maxOvers: 2 }), {
      batterId: 'b1',
      nonStrikerId: 'b2',
      bowlerId: 'bw1',
      batRuns: 0,
    });
    expect(oversEnd.isInningsComplete).toBe(true);
    expect(oversEnd.terminationReason).toBe('OVERS_COMPLETED');

    const allOut = applyDelivery(makeState({ totalPlayersPerTeam: 3, totalWickets: 1 }), {
      batterId: 'b1',
      nonStrikerId: 'b2',
      bowlerId: 'bw1',
      batRuns: 0,
      isWicket: true,
      wicketType: 'BOWLED',
    });
    expect(allOut.isInningsComplete).toBe(true);
    expect(allOut.terminationReason).toBe('ALL_OUT');

    const chase = applyDelivery(makeState({ inningsNumber: 2, target: 20, totalRuns: 17 }), {
      batterId: 'b1',
      nonStrikerId: 'b2',
      bowlerId: 'bw1',
      batRuns: 4,
    });
    expect(chase.isInningsComplete).toBe(true);
    expect(chase.terminationReason).toBe('TARGET_REACHED');

    expect(() =>
      applyDelivery(makeState({ matchStatus: 'COMPLETED' }), {
        batterId: 'b1',
        nonStrikerId: 'b2',
        bowlerId: 'bw1',
        batRuns: 1,
      }),
    ).toThrow(/completion/i);
  });

  it('calculates run rates, scorecard totals, bowler figures, extras breakdown, and tie results accurately', () => {
    expect(computeRunRate(18, 12)).toBe(9);
    expect(computeRunRate(0, 0)).toBe(0);
    expect(computeRequiredRunRate(12, 6)).toBe(12);

    const balls: BallRecordForCalc[] = [
      {
        id: '1',
        seq: 1,
        overNumber: 0,
        ballNumber: 1,
        deliveryNumber: 1,
        batterId: 'b1',
        nonStrikerId: 'b2',
        bowlerId: 'bw1',
        batRuns: 4,
        extraRuns: 0,
        totalRuns: 4,
        extraType: 'NONE',
        isLegal: true,
        isWicket: false,
        wicketType: null,
        dismissedPlayerId: null,
        fielderId: null,
      },
      {
        id: '2',
        seq: 2,
        overNumber: 0,
        ballNumber: 1,
        deliveryNumber: 2,
        batterId: 'b1',
        nonStrikerId: 'b2',
        bowlerId: 'bw1',
        batRuns: 0,
        extraRuns: 1,
        totalRuns: 1,
        extraType: 'WIDE',
        isLegal: false,
        isWicket: false,
        wicketType: null,
        dismissedPlayerId: null,
        fielderId: null,
      },
      {
        id: '3',
        seq: 3,
        overNumber: 0,
        ballNumber: 2,
        deliveryNumber: 3,
        batterId: 'b1',
        nonStrikerId: 'b2',
        bowlerId: 'bw1',
        batRuns: 6,
        extraRuns: 1,
        totalRuns: 7,
        extraType: 'NO_BALL',
        isLegal: false,
        isWicket: false,
        wicketType: null,
        dismissedPlayerId: null,
        fielderId: null,
      },
      {
        id: '4',
        seq: 4,
        overNumber: 0,
        ballNumber: 2,
        deliveryNumber: 4,
        batterId: 'b1',
        nonStrikerId: 'b2',
        bowlerId: 'bw1',
        batRuns: 0,
        extraRuns: 2,
        totalRuns: 2,
        extraType: 'BYE',
        isLegal: true,
        isWicket: false,
        wicketType: null,
        dismissedPlayerId: null,
        fielderId: null,
      },
      {
        id: '5',
        seq: 5,
        overNumber: 0,
        ballNumber: 3,
        deliveryNumber: 5,
        batterId: 'b1',
        nonStrikerId: 'b2',
        bowlerId: 'bw1',
        batRuns: 0,
        extraRuns: 0,
        totalRuns: 0,
        extraType: 'NONE',
        isLegal: true,
        isWicket: true,
        wicketType: 'RUN_OUT',
        dismissedPlayerId: 'b1',
        fielderId: 'bw2',
      },
    ];

    const scorecard = computeInningsScorecard({
      inningsId: 'inn-1',
      inningsNumber: 1,
      status: 'IN_PROGRESS',
      battingTeam: teamA,
      bowlingTeam: teamB,
      battingPlayers: batters,
      bowlingPlayers: bowlers,
      balls,
      maxOvers: 20,
      target: null,
      currentStrikerId: 'b3',
      currentNonStrikerId: 'b2',
      currentBowlerId: 'bw1',
    });

    expect(scorecard.totalRuns).toBe(14);
    expect(scorecard.extras).toEqual({
      wides: 1,
      noBalls: 1,
      byes: 2,
      legByes: 0,
      penalties: 0,
      total: 4,
    });
    expect(scorecard.legalBalls).toBe(3);
    expect(scorecard.overs).toBe('0.3');

    const b1 = scorecard.batters.find((b) => b.playerId === 'b1')!;
    expect(b1.runs).toBe(10); // 4 + 6 off no-ball
    expect(b1.balls).toBe(4); // wide excluded!
    expect(b1.isOut).toBe(true);

    const bw1 = scorecard.bowlers.find((bw) => bw.playerId === 'bw1')!;
    expect(bw1.runsConceded).toBe(12); // 4 + 1(wide) + 7(no-ball+6); 2 byes excluded!
    expect(bw1.wickets).toBe(0); // run-out not credited to bowler!

    expect(
      evaluateMatchResult({
        teamBattingFirst: teamA,
        teamBattingSecond: teamB,
        firstInningsRuns: 150,
        secondInningsRuns: 150,
        secondInningsWickets: 7,
        totalPlayersPerTeam: 11,
      }),
    ).toMatchObject({
      status: 'COMPLETED',
      winnerTeamId: null,
      isTie: true,
      resultSummary: 'Match tied',
    });

    expect(
      evaluateMatchResult({
        teamBattingFirst: teamA,
        teamBattingSecond: teamB,
        firstInningsRuns: 150,
        secondInningsRuns: 151,
        secondInningsWickets: 4,
        totalPlayersPerTeam: 11,
      }).resultSummary,
    ).toContain('won by 6 wickets');

    expect(
      evaluateMatchResult({
        teamBattingFirst: teamA,
        teamBattingSecond: teamB,
        firstInningsRuns: 160,
        secondInningsRuns: 145,
        secondInningsWickets: 9,
        totalPlayersPerTeam: 11,
      }).resultSummary,
    ).toContain('won by 15 runs');
  });

  it('prevents same bowler from bowling consecutive overs and produces deterministic seeded deliveries', () => {
    const next = selectNextBowler({
      bowlingPlayers: bowlers,
      lastBowlerId: 'bw1',
      bowlerLegalBalls: new Map([['bw1', 6]]),
      maxOversPerBowler: 4,
    });
    expect(next.id).toBe('bw2');

    const d1 = generateRealisticDelivery({
      batter: { id: 'b1', name: 'Opener 1', battingRating: 85 },
      nonStriker: { id: 'b2', name: 'Opener 2' },
      bowler: { id: 'bw1', name: 'Bowler 1', bowlingRating: 85 },
      fieldingTeamPlayers: bowlers,
      inningsNumber: 1,
      overNumber: 2,
      maxOvers: 20,
      wicketsRemaining: 10,
      requiredRunRate: null,
      profile: 'balanced',
      rng: createSeededRng(42),
    });

    const d2 = generateRealisticDelivery({
      batter: { id: 'b1', name: 'Opener 1', battingRating: 85 },
      nonStriker: { id: 'b2', name: 'Opener 2' },
      bowler: { id: 'bw1', name: 'Bowler 1', bowlingRating: 85 },
      fieldingTeamPlayers: bowlers,
      inningsNumber: 1,
      overNumber: 2,
      maxOvers: 20,
      wicketsRemaining: 10,
      requiredRunRate: null,
      profile: 'balanced',
      rng: createSeededRng(42),
    });

    expect(d1).toEqual(d2);
  });
});
