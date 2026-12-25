import {
  InningsStatus,
  MatchStatus,
  MatchType,
  PlayerRole,
  PredictionBucket,
  Prisma,
  type PrismaClient,
} from '@prisma/client';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

process.env.NODE_ENV = 'test';
process.env.LOG_LEVEL = 'silent';
process.env.JWT_SECRET = 'test-jwt-secret-value-at-least-32-chars-long';
process.env.WEB_URL = 'http://localhost:3000';
process.env.DATABASE_URL =
  process.env.TEST_DATABASE_URL ??
  'postgresql://krikbuzz:change_me_local_postgres_password@localhost:5432/krikbuzz_test?schema=public';
process.env.REDIS_URL = process.env.TEST_REDIS_URL ?? 'redis://localhost:6380';

let prisma: PrismaClient;
let disconnectDatabase: () => Promise<void>;

beforeAll(async () => {
  const prismaModule = await import('../infrastructure/prisma.js');
  prisma = prismaModule.prisma;
  disconnectDatabase = prismaModule.disconnectDatabase;
});

beforeEach(async () => {
  await prisma.simulatorLock.deleteMany();
  await prisma.commentary.deleteMany();
  await prisma.chatMessage.deleteMany();
  await prisma.prediction.deleteMany();
  await prisma.ball.deleteMany();
  await prisma.innings.deleteMany();
  await prisma.matchCycle.deleteMany();
  await prisma.match.deleteMany();
  await prisma.player.deleteMany();
  await prisma.team.deleteMany();
  await prisma.user.deleteMany();
});

afterAll(async () => {
  await disconnectDatabase();
});

async function createMatchFixture() {
  const teamA = await prisma.team.create({
    data: { name: 'Team Alpha', shortName: 'ALP', country: 'India' },
  });
  const teamB = await prisma.team.create({
    data: { name: 'Team Beta', shortName: 'BET', country: 'Australia' },
  });
  const batter = await prisma.player.create({
    data: { name: 'Batter One', teamId: teamA.id, role: PlayerRole.BATTER },
  });
  const bowler = await prisma.player.create({
    data: { name: 'Bowler One', teamId: teamB.id, role: PlayerRole.BOWLER },
  });
  const match = await prisma.match.create({
    data: {
      id: 'demo',
      title: 'Alpha vs Beta',
      teamAId: teamA.id,
      teamBId: teamB.id,
      venue: 'Test Stadium',
      matchType: MatchType.T20,
      status: MatchStatus.LIVE,
    },
  });
  const cycle = await prisma.matchCycle.create({
    data: {
      matchId: match.id,
      cycleNumber: 1,
      status: 'LIVE',
      currentInnings: 1,
    },
  });
  const innings = await prisma.innings.create({
    data: {
      matchId: match.id,
      cycleId: cycle.id,
      inningsNumber: 1,
      battingTeamId: teamA.id,
      bowlingTeamId: teamB.id,
      status: InningsStatus.IN_PROGRESS,
    },
  });
  const user = await prisma.user.create({
    data: {
      name: 'Test Fan',
      email: 'dbfan@example.com',
      passwordHash: 'hashed-value',
    },
  });

  return { teamA, teamB, batter, bowler, match, cycle, innings, user };
}

describe('Database constraints and relationships', () => {
  it('enforces unique user email', async () => {
    await prisma.user.create({
      data: { name: 'One', email: 'uniq@example.com', passwordHash: 'h1' },
    });

    await expect(
      prisma.user.create({
        data: { name: 'Two', email: 'uniq@example.com', passwordHash: 'h2' },
      }),
    ).rejects.toThrow(Prisma.PrismaClientKnownRequestError);
  });

  it('supports string match ID "demo" and enforces uniqueness', async () => {
    const { teamA, teamB } = await createMatchFixture();

    await expect(
      prisma.match.create({
        data: {
          id: 'demo',
          title: 'Duplicate Demo',
          teamAId: teamA.id,
          teamBId: teamB.id,
          venue: 'Venue',
          matchType: MatchType.T20,
        },
      }),
    ).rejects.toThrow(Prisma.PrismaClientKnownRequestError);
  });

  it('enforces unique prediction per user, match, cycle, innings, and over', async () => {
    const { user, match, cycle, innings } = await createMatchFixture();

    await prisma.prediction.create({
      data: {
        userId: user.id,
        matchId: match.id,
        cycleId: cycle.id,
        inningsId: innings.id,
        inningsNumber: 1,
        overNumber: 1,
        bucket: PredictionBucket.SIX_TO_TEN,
      },
    });

    await expect(
      prisma.prediction.create({
        data: {
          userId: user.id,
          matchId: match.id,
          cycleId: cycle.id,
          inningsId: innings.id,
          inningsNumber: 1,
          overNumber: 1,
          bucket: PredictionBucket.ELEVEN_PLUS,
        },
      }),
    ).rejects.toThrow(Prisma.PrismaClientKnownRequestError);
  });

  it('enforces unique ball sequence per match and unique active commentary per ball', async () => {
    const { match, innings, batter, bowler } = await createMatchFixture();

    const ball = await prisma.ball.create({
      data: {
        matchId: match.id,
        inningsId: innings.id,
        seq: 1,
        overNumber: 0,
        ballNumber: 1,
        batterId: batter.id,
        bowlerId: bowler.id,
        runs: 4,
      },
    });

    await expect(
      prisma.ball.create({
        data: {
          matchId: match.id,
          inningsId: innings.id,
          seq: 1,
          overNumber: 0,
          ballNumber: 2,
          batterId: batter.id,
          bowlerId: bowler.id,
          runs: 1,
        },
      }),
    ).rejects.toThrow(Prisma.PrismaClientKnownRequestError);

    await prisma.commentary.create({
      data: {
        matchId: match.id,
        inningsId: innings.id,
        ballId: ball.id,
        ballSeq: ball.seq,
        text: 'Driven through the covers for four.',
        content: 'Driven through the covers for four.',
        provider: 'gemini',
        generatedAt: new Date(),
      },
    });

    await expect(
      prisma.commentary.create({
        data: {
          matchId: match.id,
          inningsId: innings.id,
          ballId: ball.id,
          ballSeq: ball.seq,
          text: 'Duplicate active commentary.',
          provider: 'groq',
          generatedAt: new Date(),
        },
      }),
    ).rejects.toThrow(Prisma.PrismaClientKnownRequestError);
  });

  it('restricts deleting users with predictions and cascades ball commentary cleanup', async () => {
    const { user, match, cycle, innings, batter, bowler } = await createMatchFixture();

    await prisma.prediction.create({
      data: {
        userId: user.id,
        matchId: match.id,
        cycleId: cycle.id,
        inningsId: innings.id,
        inningsNumber: 1,
        overNumber: 2,
        bucket: PredictionBucket.ZERO_TO_FIVE,
      },
    });

    await expect(prisma.user.delete({ where: { id: user.id } })).rejects.toThrow(
      Prisma.PrismaClientKnownRequestError,
    );

    const ball = await prisma.ball.create({
      data: {
        matchId: match.id,
        inningsId: innings.id,
        seq: 10,
        overNumber: 1,
        ballNumber: 4,
        batterId: batter.id,
        bowlerId: bowler.id,
        runs: 6,
      },
    });
    await prisma.commentary.create({
      data: {
        matchId: match.id,
        inningsId: innings.id,
        ballId: ball.id,
        ballSeq: ball.seq,
        text: 'Launched over long-on!',
        content: 'Launched over long-on!',
        provider: 'gemini',
        generatedAt: new Date(),
      },
    });

    await prisma.ball.delete({ where: { id: ball.id } });
    const remaining = await prisma.commentary.findUnique({ where: { ballId: ball.id } });
    expect(remaining).toBeNull();
  });
});
