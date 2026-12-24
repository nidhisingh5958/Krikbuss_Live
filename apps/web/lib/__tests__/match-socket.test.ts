import type { BallHistoryItem, MatchDetail } from '@krikbuzz/shared';
import { describe, expect, it } from 'vitest';
import {
  computeReconnectDelayMs,
  mergeRecoveredBalls,
  processIncomingBall,
} from '../match-socket-state';

function makeBall(seq: number, batRuns = 0): BallHistoryItem {
  return {
    id: `ball-${seq}`,
    matchId: 'demo',
    cycleId: 'cycle-1',
    inningsId: 'inn-1',
    inningsNumber: 1,
    seq,
    overNumber: Math.floor((seq - 1) / 6),
    ballNumber: ((seq - 1) % 6) + 1,
    deliveryNumber: ((seq - 1) % 6) + 1,
    batter: { id: 'b1', name: 'Rohan Mehta' },
    nonStriker: { id: 'b2', name: 'Arjun Verma' },
    bowler: { id: 'bw1', name: 'Connor Reid' },
    batRuns,
    extraRuns: 0,
    totalRuns: batRuns,
    extraType: 'NONE',
    isLegal: true,
    isWicket: false,
    wicketType: null,
    dismissedPlayer: null,
    fielder: null,
    commentary: null,
    createdAt: new Date().toISOString(),
  };
}

function makeDetail(balls: BallHistoryItem[], lastBallSeq: number): MatchDetail {
  return {
    id: 'demo',
    title: 'Demo',
    venue: 'Wankhede',
    matchType: 'T20',
    maxOvers: 20,
    status: 'LIVE',
    currentInnings: 1,
    activeCycleNumber: 1,
    lastBallSeq,
    resultSummary: null,
    startedAt: null,
    endedAt: null,
    teamA: { id: 'a', name: 'Mumbai', shortName: 'MUM', country: 'India', logoUrl: null },
    teamB: { id: 'b', name: 'Sydney', shortName: 'SYD', country: 'Australia', logoUrl: null },
    currentCycle: null,
    battingTeam: null,
    bowlingTeam: null,
    currentBatter: null,
    nonStriker: null,
    currentBowler: null,
    target: null,
    currentScorecard: null,
    inningsScorecards: [],
    recentBalls: balls,
    simulatorRunning: true,
  };
}

describe('match-socket state logic', () => {
  it('applies contiguous ball updates and suppresses duplicates', () => {
    const initial = makeDetail([makeBall(1, 4)], 1);

    const dup = processIncomingBall({
      detail: initial,
      lastSeq: 1,
      seq: 1,
      ball: makeBall(1, 4),
      scorecard: null,
    });
    expect(dup.action).toBe('duplicate');
    expect(dup.nextLastSeq).toBe(1);
    expect(dup.nextDetail?.recentBalls.length).toBe(1);

    const next = processIncomingBall({
      detail: initial,
      lastSeq: 1,
      seq: 2,
      ball: makeBall(2, 6),
      scorecard: null,
    });
    expect(next.action).toBe('applied');
    expect(next.nextLastSeq).toBe(2);
    expect(next.nextDetail?.recentBalls.map((b) => b.seq)).toEqual([1, 2]);
  });

  it('detects sequence gaps and merges recovered balls cleanly without duplicates', () => {
    const initial = makeDetail([makeBall(1, 0), makeBall(2, 1)], 2);

    const gap = processIncomingBall({
      detail: initial,
      lastSeq: 2,
      seq: 5,
      ball: makeBall(5, 4),
      scorecard: null,
    });
    expect(gap.action).toBe('gap');
    expect(gap.gapFromSeq).toBe(2);
    expect(gap.nextLastSeq).toBe(2);

    const merged = mergeRecoveredBalls(
      initial,
      [makeBall(2, 1), makeBall(3, 0), makeBall(4, 2)],
      2,
    );
    expect(merged.nextLastSeq).toBe(4);
    expect(merged.nextDetail.recentBalls.map((b) => b.seq)).toEqual([1, 2, 3, 4]);
  });

  it('computes bounded exponential reconnect delay with jitter', () => {
    const d0 = computeReconnectDelayMs(0);
    const d1 = computeReconnectDelayMs(1);
    const d10 = computeReconnectDelayMs(10);
    expect(d0).toBeGreaterThanOrEqual(500);
    expect(d0).toBeLessThanOrEqual(900);
    expect(d1).toBeGreaterThanOrEqual(1000);
    expect(d10).toBeLessThanOrEqual(10_400);
  });
});
