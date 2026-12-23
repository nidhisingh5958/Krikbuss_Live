import fs from 'node:fs';
import path from 'node:path';
import dotenv from 'dotenv';
import {
  InningsStatus,
  MatchCycleStatus,
  MatchStatus,
  MatchType,
  PlayerRole,
  PrismaClient,
} from '@prisma/client';
import { seedAdmin } from './seed-admin.js';

const loadDotEnv = (): void => {
  const candidates = [
    path.resolve(process.cwd(), '.env'),
    path.resolve(process.cwd(), '../../.env'),
  ];
  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) {
      dotenv.config({ path: candidate });
      return;
    }
  }
};

interface SeedPlayer {
  name: string;
  role: PlayerRole;
  battingStyle: string;
  bowlingStyle: string | null;
  battingRating: number;
  bowlingRating: number;
  battingOrder: number;
}

const TEAM_A_PLAYERS: SeedPlayer[] = [
  {
    name: 'Rohan Mehta',
    role: PlayerRole.BATTER,
    battingStyle: 'Right-hand bat',
    bowlingStyle: null,
    battingRating: 88,
    bowlingRating: 25,
    battingOrder: 1,
  },
  {
    name: 'Arjun Verma',
    role: PlayerRole.BATTER,
    battingStyle: 'Right-hand bat',
    bowlingStyle: null,
    battingRating: 85,
    bowlingRating: 22,
    battingOrder: 2,
  },
  {
    name: 'Kabir Iyer',
    role: PlayerRole.WICKET_KEEPER,
    battingStyle: 'Right-hand bat',
    bowlingStyle: null,
    battingRating: 84,
    bowlingRating: 15,
    battingOrder: 3,
  },
  {
    name: 'Siddharth Rao',
    role: PlayerRole.BATTER,
    battingStyle: 'Left-hand bat',
    bowlingStyle: null,
    battingRating: 81,
    bowlingRating: 30,
    battingOrder: 4,
  },
  {
    name: 'Dev Sharma',
    role: PlayerRole.ALL_ROUNDER,
    battingStyle: 'Left-hand bat',
    bowlingStyle: 'Slow left-arm orthodox',
    battingRating: 78,
    bowlingRating: 80,
    battingOrder: 5,
  },
  {
    name: 'Vikram Nair',
    role: PlayerRole.ALL_ROUNDER,
    battingStyle: 'Right-hand bat',
    bowlingStyle: 'Right-arm medium-fast',
    battingRating: 74,
    bowlingRating: 82,
    battingOrder: 6,
  },
  {
    name: 'Aarav Joshi',
    role: PlayerRole.ALL_ROUNDER,
    battingStyle: 'Right-hand bat',
    bowlingStyle: 'Right-arm offbreak',
    battingRating: 69,
    bowlingRating: 76,
    battingOrder: 7,
  },
  {
    name: 'Kunal Deshmukh',
    role: PlayerRole.BOWLER,
    battingStyle: 'Right-hand bat',
    bowlingStyle: 'Left-arm medium-fast',
    battingRating: 52,
    bowlingRating: 81,
    battingOrder: 8,
  },
  {
    name: 'Pranav Kulkarni',
    role: PlayerRole.BOWLER,
    battingStyle: 'Right-hand bat',
    bowlingStyle: 'Right-arm fast',
    battingRating: 45,
    bowlingRating: 87,
    battingOrder: 9,
  },
  {
    name: 'Harsh Patel',
    role: PlayerRole.BOWLER,
    battingStyle: 'Right-hand bat',
    bowlingStyle: 'Right-arm legbreak',
    battingRating: 40,
    bowlingRating: 85,
    battingOrder: 10,
  },
  {
    name: 'Nikhil Menon',
    role: PlayerRole.BOWLER,
    battingStyle: 'Left-hand bat',
    bowlingStyle: 'Left-arm fast',
    battingRating: 36,
    bowlingRating: 83,
    battingOrder: 11,
  },
];

const TEAM_B_PLAYERS: SeedPlayer[] = [
  {
    name: 'Liam Carter',
    role: PlayerRole.BATTER,
    battingStyle: 'Left-hand bat',
    bowlingStyle: null,
    battingRating: 87,
    bowlingRating: 20,
    battingOrder: 1,
  },
  {
    name: 'Jack Thornton',
    role: PlayerRole.BATTER,
    battingStyle: 'Right-hand bat',
    bowlingStyle: null,
    battingRating: 84,
    bowlingRating: 24,
    battingOrder: 2,
  },
  {
    name: 'Ben Harper',
    role: PlayerRole.WICKET_KEEPER,
    battingStyle: 'Left-hand bat',
    bowlingStyle: null,
    battingRating: 82,
    bowlingRating: 15,
    battingOrder: 3,
  },
  {
    name: 'Sam Dawson',
    role: PlayerRole.BATTER,
    battingStyle: 'Right-hand bat',
    bowlingStyle: null,
    battingRating: 80,
    bowlingRating: 28,
    battingOrder: 4,
  },
  {
    name: 'Noah Mitchell',
    role: PlayerRole.ALL_ROUNDER,
    battingStyle: 'Right-hand bat',
    bowlingStyle: 'Right-arm fast-medium',
    battingRating: 77,
    bowlingRating: 81,
    battingOrder: 5,
  },
  {
    name: 'Ethan Brooks',
    role: PlayerRole.ALL_ROUNDER,
    battingStyle: 'Left-hand bat',
    bowlingStyle: 'Right-arm offbreak',
    battingRating: 73,
    bowlingRating: 79,
    battingOrder: 6,
  },
  {
    name: 'Mason Kelly',
    role: PlayerRole.ALL_ROUNDER,
    battingStyle: 'Right-hand bat',
    bowlingStyle: 'Left-arm orthodox',
    battingRating: 66,
    bowlingRating: 75,
    battingOrder: 7,
  },
  {
    name: 'Dylan Walsh',
    role: PlayerRole.BOWLER,
    battingStyle: 'Right-hand bat',
    bowlingStyle: 'Right-arm medium-fast',
    battingRating: 50,
    bowlingRating: 82,
    battingOrder: 8,
  },
  {
    name: 'Connor Reid',
    role: PlayerRole.BOWLER,
    battingStyle: 'Right-hand bat',
    bowlingStyle: 'Left-arm fast',
    battingRating: 44,
    bowlingRating: 88,
    battingOrder: 9,
  },
  {
    name: 'Oliver Hayes',
    role: PlayerRole.BOWLER,
    battingStyle: 'Right-hand bat',
    bowlingStyle: 'Right-arm legbreak',
    battingRating: 39,
    bowlingRating: 84,
    battingOrder: 10,
  },
  {
    name: 'Lucas Grant',
    role: PlayerRole.BOWLER,
    battingStyle: 'Left-hand bat',
    bowlingStyle: 'Right-arm fast',
    battingRating: 34,
    bowlingRating: 83,
    battingOrder: 11,
  },
];

async function seed(): Promise<void> {
  loadDotEnv();
  const prisma = new PrismaClient();

  try {
    // 1. Seed two teams idempotently without overwriting existing fields.
    const teamA = await prisma.team.upsert({
      where: { shortName: 'MUM' },
      update: {},
      create: {
        name: 'Mumbai Strikers',
        shortName: 'MUM',
        country: 'India',
        logoUrl: null,
      },
    });

    const teamB = await prisma.team.upsert({
      where: { shortName: 'SYD' },
      update: {},
      create: {
        name: 'Sydney Comets',
        shortName: 'SYD',
        country: 'Australia',
        logoUrl: null,
      },
    });

    // 2. Seed 11 players per team idempotently and keep attributes populated.
    const teamAIds: string[] = [];
    for (const player of TEAM_A_PLAYERS) {
      const record = await prisma.player.upsert({
        where: { teamId_name: { teamId: teamA.id, name: player.name } },
        update: {
          battingRating: player.battingRating,
          bowlingRating: player.bowlingRating,
          battingOrder: player.battingOrder,
        },
        create: {
          teamId: teamA.id,
          name: player.name,
          role: player.role,
          battingStyle: player.battingStyle,
          bowlingStyle: player.bowlingStyle,
          battingRating: player.battingRating,
          bowlingRating: player.bowlingRating,
          battingOrder: player.battingOrder,
        },
      });
      teamAIds.push(record.id);
    }

    const teamBRecords: Array<{ id: string; bowlingRating: number }> = [];
    for (const player of TEAM_B_PLAYERS) {
      const record = await prisma.player.upsert({
        where: { teamId_name: { teamId: teamB.id, name: player.name } },
        update: {
          battingRating: player.battingRating,
          bowlingRating: player.bowlingRating,
          battingOrder: player.battingOrder,
        },
        create: {
          teamId: teamB.id,
          name: player.name,
          role: player.role,
          battingStyle: player.battingStyle,
          bowlingStyle: player.bowlingStyle,
          battingRating: player.battingRating,
          bowlingRating: player.bowlingRating,
          battingOrder: player.battingOrder,
        },
      });
      teamBRecords.push({ id: record.id, bowlingRating: record.bowlingRating });
    }

    const openingBowler = [...teamBRecords].sort((a, b) => b.bowlingRating - a.bowlingRating)[0];

    // 3. Seed demo match (id = "demo") idempotently; do not overwrite existing match state.
    const existingDemo = await prisma.match.findUnique({ where: { id: 'demo' } });

    if (!existingDemo) {
      await prisma.match.create({
        data: {
          id: 'demo',
          title: 'Mumbai Strikers vs Sydney Comets — Demo T20',
          teamAId: teamA.id,
          teamBId: teamB.id,
          venue: 'Wankhede Stadium, Mumbai',
          matchType: MatchType.T20,
          maxOvers: 20,
          status: MatchStatus.LIVE,
          currentInnings: 1,
          activeCycleNumber: 1,
          lastBallSeq: 0,
          startedAt: new Date(),
        },
      });
    }

    // 4. Ensure active cycle 1 exists for demo match.
    const cycle1 = await prisma.matchCycle.upsert({
      where: {
        matchId_cycleNumber: {
          matchId: 'demo',
          cycleNumber: 1,
        },
      },
      update: {},
      create: {
        matchId: 'demo',
        cycleNumber: 1,
        status: MatchCycleStatus.LIVE,
        currentInnings: 1,
        startedAt: new Date(),
      },
    });

    // 5. Ensure innings 1 exists for cycle 1 (attach openers if missing, never overwrite active scores).
    const existingInnings = await prisma.innings.findUnique({
      where: {
        cycleId_inningsNumber: {
          cycleId: cycle1.id,
          inningsNumber: 1,
        },
      },
    });

    if (!existingInnings) {
      await prisma.innings.create({
        data: {
          matchId: 'demo',
          cycleId: cycle1.id,
          inningsNumber: 1,
          battingTeamId: teamA.id,
          bowlingTeamId: teamB.id,
          totalRuns: 0,
          totalWickets: 0,
          legalBalls: 0,
          extras: 0,
          strikerId: teamAIds[0] ?? null,
          nonStrikerId: teamAIds[1] ?? null,
          currentBowlerId: openingBowler?.id ?? null,
          status: InningsStatus.IN_PROGRESS,
        },
      });
    } else if (
      !existingInnings.strikerId ||
      !existingInnings.nonStrikerId ||
      !existingInnings.currentBowlerId
    ) {
      await prisma.innings.update({
        where: { id: existingInnings.id },
        data: {
          strikerId: existingInnings.strikerId ?? teamAIds[0] ?? null,
          nonStrikerId: existingInnings.nonStrikerId ?? teamAIds[1] ?? null,
          currentBowlerId: existingInnings.currentBowlerId ?? openingBowler?.id ?? null,
        },
      });
    }

    // 6. Provision admin user if ADMIN_EMAIL & ADMIN_PASSWORD are provided.
    const adminResult = await seedAdmin(prisma);

    console.log(
      `Seed complete: teams=2, players=${TEAM_A_PLAYERS.length + TEAM_B_PLAYERS.length}, demoMatch=${existingDemo ? 'exists' : 'created'}, cycle=${cycle1.cycleNumber}, admin=${adminResult.status}`,
    );
  } finally {
    await prisma.$disconnect();
  }
}

seed().catch((error: unknown) => {
  console.error('Database seed failed:', error instanceof Error ? error.message : 'Unknown error');
  process.exit(1);
});
