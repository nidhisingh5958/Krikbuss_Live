import type { BallHistoryItem, InningsScorecard, MatchDetail } from '@krikbuzz/shared';

export type MatchConnectionStatus = 'CONNECTING' | 'LIVE' | 'RECONNECTING' | 'OFFLINE';

export interface BallProcessingResult {
  action: 'applied' | 'duplicate' | 'gap';
  nextLastSeq: number;
  gapFromSeq?: number;
  nextDetail: MatchDetail | null;
}

const MAX_RECENT_BALLS = 24;

/**
 * Pure sequence-tracking & scorecard update logic shared by `useMatchSocket` and unit tests.
 */
export function processIncomingBall(params: {
  detail: MatchDetail | null;
  lastSeq: number;
  seq: number;
  ball: BallHistoryItem;
  scorecard: InningsScorecard | null;
}): BallProcessingResult {
  const { detail, lastSeq, seq, ball, scorecard } = params;

  // Duplicate or already-processed delivery — ignore without mutating timeline or scorecard.
  if (seq <= lastSeq) {
    return { action: 'duplicate', nextLastSeq: lastSeq, nextDetail: detail };
  }

  // Gap detected — caller must fetch missing balls from REST before advancing past lastSeq.
  if (lastSeq > 0 && seq > lastSeq + 1) {
    return {
      action: 'gap',
      nextLastSeq: lastSeq,
      gapFromSeq: lastSeq,
      nextDetail: detail,
    };
  }

  if (!detail) {
    return { action: 'applied', nextLastSeq: seq, nextDetail: null };
  }

  const existingIds = new Set(detail.recentBalls.map((b) => b.seq));
  const nextRecentBalls = existingIds.has(ball.seq)
    ? detail.recentBalls
    : [...detail.recentBalls, ball].sort((a, b) => a.seq - b.seq).slice(-MAX_RECENT_BALLS);

  let nextScorecards = detail.inningsScorecards;
  let nextCurrentScorecard = detail.currentScorecard;
  let nextCurrentBatter = detail.currentBatter;
  let nextNonStriker = detail.nonStriker;
  let nextCurrentBowler = detail.currentBowler;
  let nextBattingTeam = detail.battingTeam;
  let nextBowlingTeam = detail.bowlingTeam;
  let nextCurrentInnings = detail.currentInnings;
  let nextTarget = detail.target;

  if (scorecard) {
    const idx = detail.inningsScorecards.findIndex((s) => s.inningsId === scorecard.inningsId);
    if (idx >= 0) {
      nextScorecards = [...detail.inningsScorecards];
      nextScorecards[idx] = scorecard;
    } else {
      nextScorecards = [...detail.inningsScorecards, scorecard].sort(
        (a, b) => a.inningsNumber - b.inningsNumber,
      );
    }

    nextCurrentScorecard = scorecard;
    nextCurrentInnings = scorecard.inningsNumber;
    nextBattingTeam = scorecard.battingTeam;
    nextBowlingTeam = scorecard.bowlingTeam;
    nextTarget = scorecard.target;
    nextCurrentBatter =
      scorecard.batters.find((b) => b.playerId === scorecard.currentStrikerId) ?? null;
    nextNonStriker =
      scorecard.batters.find((b) => b.playerId === scorecard.currentNonStrikerId) ?? null;
    nextCurrentBowler =
      scorecard.bowlers.find((b) => b.playerId === scorecard.currentBowlerId) ?? null;
  }

  return {
    action: 'applied',
    nextLastSeq: seq,
    nextDetail: {
      ...detail,
      lastBallSeq: Math.max(detail.lastBallSeq, seq),
      currentInnings: nextCurrentInnings,
      battingTeam: nextBattingTeam,
      bowlingTeam: nextBowlingTeam,
      currentBatter: nextCurrentBatter,
      nonStriker: nextNonStriker,
      currentBowler: nextCurrentBowler,
      target: nextTarget,
      currentScorecard: nextCurrentScorecard,
      inningsScorecards: nextScorecards,
      recentBalls: nextRecentBalls,
    },
  };
}

export function mergeRecoveredBalls(
  detail: MatchDetail,
  recoveredBalls: BallHistoryItem[],
  currentLastSeq: number,
): { nextDetail: MatchDetail; nextLastSeq: number } {
  const bySeq = new Map<number, BallHistoryItem>();
  for (const b of detail.recentBalls) {
    bySeq.set(b.seq, b);
  }
  let nextLastSeq = currentLastSeq;
  for (const b of recoveredBalls) {
    bySeq.set(b.seq, b);
    if (b.seq > nextLastSeq) {
      nextLastSeq = b.seq;
    }
  }
  const merged = [...bySeq.values()].sort((a, b) => a.seq - b.seq).slice(-MAX_RECENT_BALLS);
  return {
    nextLastSeq,
    nextDetail: {
      ...detail,
      lastBallSeq: Math.max(detail.lastBallSeq, nextLastSeq),
      recentBalls: merged,
    },
  };
}

export function computeReconnectDelayMs(attempt: number): number {
  const base = Math.min(10_000, 500 * Math.pow(2, Math.max(0, attempt)));
  const jitter = Math.floor(Math.random() * 400);
  return base + jitter;
}
