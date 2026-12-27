import {
  InningsStatus,
  MatchCycleStatus,
  MatchStatus,
  MatchType,
  type PrismaClient,
} from '@prisma/client';
import type { BallExtraType, PlayerSummary, TeamSummary, WicketType } from '@krikbuzz/shared';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  applyDelivery,
  computeInningsScorecard,
  formatOvers,
  selectNextBatter,
} from '../modules/cricket/cricket.engine.js';
import type {
  BallRecordForCalc,
  DeliveryInput,
  InningsState,
} from '../modules/cricket/cricket.types.js';
import type { CommittedBallOutcome } from '../modules/cricket/cricket.repository.js';

let prisma: PrismaClient;
let disconnectDatabase: () => Promise<void>;
let disconnectRedis: () => Promise<void>;
let closeCommentaryQueue: () => Promise<void>;
let recordBall: (matchId: string, delivery: DeliveryInput) => Promise<CommittedBallOutcome>;

// Deterministic PRNG (Mulberry32) for reproducible property-based fuzz runs.
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function makeRoster(teamId: string, prefix: string): PlayerSummary[] {
  return Array.from({ length: 11 }, (_, i) => ({
    id: `${prefix}-${i + 1}`,
    name: `${prefix} Player ${i + 1}`,
    teamId,
    role: i < 5 ? 'BATTER' : i < 7 ? 'ALL_ROUNDER' : 'BOWLER',
    battingStyle: 'Right-hand',
    bowlingStyle: 'Right-arm medium',
    battingRating: 75,
    bowlingRating: 75,
    battingOrder: i + 1,
  }));
}

beforeAll(async () => {
  const prismaMod = await import('../infrastructure/prisma.js');
  const redisMod = await import('../infrastructure/redis.js');
  const queueMod = await import('../modules/ai/commentary/commentary.queue.js');
  const cricketMod = await import('../modules/cricket/cricket.service.js');

  prisma = prismaMod.prisma;
  disconnectDatabase = prismaMod.disconnectDatabase;
  disconnectRedis = redisMod.disconnectRedis;
  closeCommentaryQueue = queueMod.closeCommentaryQueue;
  recordBall = cricketMod.recordBall;
});

beforeEach(async () => {
  await prisma.commentary.deleteMany();
  await prisma.inningsSummary.deleteMany();
  await prisma.chatMessage.deleteMany();
  await prisma.prediction.deleteMany();
  await prisma.ball.deleteMany();
  await prisma.innings.deleteMany();
  await prisma.matchCycle.deleteMany();
  await prisma.match.deleteMany();
  await prisma.player.deleteMany();
  await prisma.team.deleteMany();
});

afterAll(async () => {
  await closeCommentaryQueue();
  await disconnectRedis();
  await disconnectDatabase();
});

describe('Part 9 — Cricket Engine Property-Based Invariants & RETIRED_HURT Regression', () => {
  it('excludes RETIRED_HURT from team totalWickets, fallOfWickets, and batter isOut in scorecard', () => {
    const teamA: TeamSummary = {
      id: 'ta',
      name: 'Team A',
      shortName: 'TMA',
      country: 'IN',
      logoUrl: null,
    };
    const teamB: TeamSummary = {
      id: 'tb',
      name: 'Team B',
      shortName: 'TMB',
      country: 'AU',
      logoUrl: null,
    };
    const battingPlayers = makeRoster('ta', 'a');
    const bowlingPlayers = makeRoster('tb', 'b');

    const balls: BallRecordForCalc[] = [
      {
        id: 'b1',
        seq: 1,
        overNumber: 0,
        ballNumber: 1,
        deliveryNumber: 1,
        batterId: battingPlayers[0]!.id,
        nonStrikerId: battingPlayers[1]!.id,
        bowlerId: bowlingPlayers[8]!.id,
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
        id: 'b2',
        seq: 2,
        overNumber: 0,
        ballNumber: 2,
        deliveryNumber: 2,
        batterId: battingPlayers[0]!.id,
        nonStrikerId: battingPlayers[1]!.id,
        bowlerId: bowlingPlayers[8]!.id,
        batRuns: 0,
        extraRuns: 0,
        totalRuns: 0,
        extraType: 'NONE',
        isLegal: true,
        isWicket: true,
        wicketType: 'RETIRED_HURT',
        dismissedPlayerId: battingPlayers[0]!.id,
        fielderId: null,
      },
      {
        id: 'b3',
        seq: 3,
        overNumber: 0,
        ballNumber: 3,
        deliveryNumber: 3,
        batterId: battingPlayers[2]!.id,
        nonStrikerId: battingPlayers[1]!.id,
        bowlerId: bowlingPlayers[8]!.id,
        batRuns: 0,
        extraRuns: 0,
        totalRuns: 0,
        extraType: 'NONE',
        isLegal: true,
        isWicket: true,
        wicketType: 'BOWLED',
        dismissedPlayerId: battingPlayers[2]!.id,
        fielderId: null,
      },
    ];

    const sc = computeInningsScorecard({
      inningsId: 'inn-1',
      inningsNumber: 1,
      status: 'IN_PROGRESS',
      battingTeam: teamA,
      bowlingTeam: teamB,
      battingPlayers,
      bowlingPlayers,
      balls,
      maxOvers: 20,
      target: null,
      currentStrikerId: battingPlayers[3]!.id,
      currentNonStrikerId: battingPlayers[1]!.id,
      currentBowlerId: bowlingPlayers[8]!.id,
    });

    expect(sc.totalWickets).toBe(1);
    expect(sc.fallOfWickets).toHaveLength(1);
    expect(sc.fallOfWickets[0]?.playerId).toBe(battingPlayers[2]!.id);
    expect(sc.batters.find((b) => b.playerId === battingPlayers[0]!.id)?.isOut).toBe(false);
    expect(sc.batters.find((b) => b.playerId === battingPlayers[2]!.id)?.isOut).toBe(true);
  });

  it('maintains core scoring invariants across 25 randomized full innings sequences', () => {
    const teamA: TeamSummary = {
      id: 'ta',
      name: 'Team A',
      shortName: 'TMA',
      country: 'IN',
      logoUrl: null,
    };
    const teamB: TeamSummary = {
      id: 'tb',
      name: 'Team B',
      shortName: 'TMB',
      country: 'AU',
      logoUrl: null,
    };
    const battingPlayers = makeRoster('ta', 'a');
    const bowlingPlayers = makeRoster('tb', 'b');

    for (let seed = 1; seed <= 25; seed += 1) {
      const rng = mulberry32(seed * 7919);
      const maxOvers = 5;
      let state: InningsState = {
        inningsId: `inn-${seed}`,
        matchId: `m-${seed}`,
        cycleId: `c-${seed}`,
        inningsNumber: 1,
        matchType: 'T20',
        maxOvers,
        totalPlayersPerTeam: 11,
        totalRuns: 0,
        totalWickets: 0,
        legalBalls: 0,
        extras: 0,
        currentOverDeliveries: 0,
        strikerId: battingPlayers[0]!.id,
        nonStrikerId: battingPlayers[1]!.id,
        currentBowlerId: bowlingPlayers[8]!.id,
        lastBowlerId: null,
        dismissedPlayerIds: [],
        target: null,
        status: 'IN_PROGRESS',
        matchStatus: 'LIVE',
      };

      const balls: BallRecordForCalc[] = [];
      const seqSet = new Set<number>();
      let seq = 0;

      while (state.status !== 'COMPLETED' && seq < 120) {
        seq += 1;
        const r = rng();
        let extraType: BallExtraType = 'NONE';
        let batRuns = 0;
        let extraRuns = 0;
        let isWicket = false;
        let wicketType: WicketType | undefined;

        if (r < 0.08) {
          extraType = 'WIDE';
          extraRuns = 1 + (rng() < 0.2 ? 1 : 0);
        } else if (r < 0.13) {
          extraType = 'NO_BALL';
          extraRuns = 1;
          batRuns = rng() < 0.4 ? 4 : rng() < 0.6 ? 1 : 0;
        } else if (r < 0.18) {
          extraType = rng() < 0.5 ? 'BYE' : 'LEG_BYE';
          extraRuns = 1 + Math.floor(rng() * 2);
        } else if (r < 0.27) {
          isWicket = true;
          const wtRoll = rng();
          wicketType =
            wtRoll < 0.35 ? 'BOWLED' : wtRoll < 0.65 ? 'CAUGHT' : wtRoll < 0.85 ? 'LBW' : 'RUN_OUT';
        } else {
          const runRoll = rng();
          batRuns =
            runRoll < 0.3 ? 0 : runRoll < 0.6 ? 1 : runRoll < 0.78 ? 2 : runRoll < 0.9 ? 4 : 6;
        }

        const strikerId = state.strikerId!;
        const nonStrikerId = state.nonStrikerId!;
        const bowlerId = state.currentBowlerId!;

        const dismissedAfter = new Set(state.dismissedPlayerIds);
        if (isWicket && wicketType !== 'RETIRED_HURT') {
          dismissedAfter.add(strikerId);
        }
        const activeAfter = new Set(
          [strikerId, nonStrikerId].filter((id) => !dismissedAfter.has(id)),
        );
        const incoming = isWicket
          ? (selectNextBatter(battingPlayers, dismissedAfter, activeAfter)?.id ?? null)
          : null;

        const prevLegal = state.legalBalls;
        const applied = applyDelivery(
          state,
          {
            batterId: strikerId,
            nonStrikerId,
            bowlerId,
            batRuns,
            extraRuns,
            extraType,
            isWicket,
            wicketType,
            dismissedPlayerId: isWicket ? strikerId : undefined,
            fielderId:
              wicketType === 'CAUGHT' || wicketType === 'RUN_OUT'
                ? bowlingPlayers[0]!.id
                : undefined,
          },
          incoming,
        );

        expect(applied.nextLegalBalls).toBeGreaterThanOrEqual(prevLegal);
        expect(applied.nextTotalWickets).toBeLessThanOrEqual(10);
        expect(seqSet.has(seq)).toBe(false);
        seqSet.add(seq);

        balls.push({
          id: `ball-${seed}-${seq}`,
          seq,
          overNumber: applied.overNumber,
          ballNumber: applied.ballNumber,
          deliveryNumber: applied.deliveryNumber,
          batterId: strikerId,
          nonStrikerId,
          bowlerId,
          batRuns: applied.batRuns,
          extraRuns: applied.extraRuns,
          totalRuns: applied.totalRuns,
          extraType: applied.extraType,
          isLegal: applied.isLegal,
          isWicket: applied.isWicket,
          wicketType: applied.wicketType,
          dismissedPlayerId: applied.dismissedPlayerId,
          fielderId: applied.fielderId,
        });

        state = {
          ...state,
          totalRuns: applied.nextTotalRuns,
          totalWickets: applied.nextTotalWickets,
          legalBalls: applied.nextLegalBalls,
          extras: applied.nextExtras,
          currentOverDeliveries: applied.isOverComplete ? 0 : state.currentOverDeliveries + 1,
          strikerId: applied.nextStrikerId,
          nonStrikerId: applied.nextNonStrikerId,
          currentBowlerId: applied.isOverComplete
            ? bowlingPlayers[((applied.overNumber + 1) % 3) + 8]!.id
            : bowlerId,
          lastBowlerId: applied.nextLastBowlerId,
          dismissedPlayerIds:
            isWicket && wicketType !== 'RETIRED_HURT'
              ? [...state.dismissedPlayerIds, strikerId]
              : state.dismissedPlayerIds,
          status: applied.nextInningsStatus,
        };
      }

      const sc = computeInningsScorecard({
        inningsId: state.inningsId,
        inningsNumber: 1,
        status: state.status,
        battingTeam: teamA,
        bowlingTeam: teamB,
        battingPlayers,
        bowlingPlayers,
        balls,
        maxOvers,
        target: null,
        currentStrikerId: state.strikerId,
        currentNonStrikerId: state.nonStrikerId,
        currentBowlerId: state.currentBowlerId,
      });

      const sumBatRuns = sc.batters.reduce((sum, b) => sum + b.runs, 0);
      expect(sc.totalRuns).toBe(state.totalRuns);
      expect(sc.totalRuns).toBe(sumBatRuns + sc.extras.total);
      expect(sc.totalWickets).toBe(state.totalWickets);
      expect(sc.totalWickets).toBeLessThanOrEqual(10);
      expect(sc.legalBalls).toBe(state.legalBalls);
      expect(sc.overs).toBe(formatOvers(sc.legalBalls));
      expect(sc.fallOfWickets).toHaveLength(sc.totalWickets);
    }
  });
});

describe('Part 9 — Concurrency & Atomic Sequence Allocation', () => {
  it('allocates strictly gap-free unique seq numbers under 6 concurrent writes', async () => {
    const teamA = await prisma.team.create({
      data: { name: 'Race Team A', shortName: 'RTA', country: 'India' },
    });
    const teamB = await prisma.team.create({
      data: { name: 'Race Team B', shortName: 'RTB', country: 'Australia' },
    });
    const batters = await Promise.all(
      ['A1', 'A2', 'A3', 'A4', 'A5'].map((name, i) =>
        prisma.player.create({
          data: { name, teamId: teamA.id, role: 'BATTER', battingOrder: i + 1 },
        }),
      ),
    );
    const bowlers = await Promise.all(
      ['B1', 'B2'].map((name, i) =>
        prisma.player.create({
          data: { name, teamId: teamB.id, role: 'BOWLER', battingOrder: i + 1 },
        }),
      ),
    );
    await prisma.match.create({
      data: {
        id: 'race-match',
        title: 'Race Test',
        teamAId: teamA.id,
        teamBId: teamB.id,
        venue: 'Test Ground',
        matchType: MatchType.T20,
        maxOvers: 20,
        status: MatchStatus.LIVE,
        currentInnings: 1,
        activeCycleNumber: 1,
        lastBallSeq: 0,
      },
    });
    const cycle = await prisma.matchCycle.create({
      data: {
        matchId: 'race-match',
        cycleNumber: 1,
        status: MatchCycleStatus.LIVE,
        currentInnings: 1,
      },
    });
    await prisma.innings.create({
      data: {
        matchId: 'race-match',
        cycleId: cycle.id,
        inningsNumber: 1,
        battingTeamId: teamA.id,
        bowlingTeamId: teamB.id,
        strikerId: batters[0]!.id,
        nonStrikerId: batters[1]!.id,
        currentBowlerId: bowlers[0]!.id,
        status: InningsStatus.IN_PROGRESS,
      },
    });

    // Fire 6 simultaneous deliveries at the match row lock.
    const results = await Promise.all(
      Array.from({ length: 6 }, () =>
        recordBall('race-match', {
          batterId: batters[0]!.id,
          nonStrikerId: batters[1]!.id,
          bowlerId: bowlers[0]!.id,
          batRuns: 1,
          extraRuns: 0,
          extraType: 'NONE',
          isWicket: false,
        }),
      ),
    );

    const seqs = results.map((r) => r.seq).sort((a, b) => a - b);
    expect(seqs).toEqual([1, 2, 3, 4, 5, 6]);

    const match = await prisma.match.findUniqueOrThrow({ where: { id: 'race-match' } });
    expect(match.lastBallSeq).toBe(6);

    const dbBalls = await prisma.ball.findMany({
      where: { matchId: 'race-match' },
      orderBy: { seq: 'asc' },
    });
    expect(dbBalls.map((b) => b.seq)).toEqual([1, 2, 3, 4, 5, 6]);
    expect(dbBalls.reduce((sum, b) => sum + b.totalRuns, 0)).toBe(6);

    // Every persisted ball must have a durable PENDING commentary outbox row.
    const commentaryCount = await prisma.commentary.count({
      where: { matchId: 'race-match' },
    });
    expect(commentaryCount).toBe(6);
  });
});
