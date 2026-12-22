import fs from 'node:fs';
import path from 'node:path';
import dotenv from 'dotenv';
import { InningsStatus, MatchStatus, MatchType, PlayerRole, PrismaClient } from '@prisma/client';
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
}

const TEAM_A_PLAYERS: SeedPlayer[] = [
  {
    name: 'Rohan Mehta',
    role: PlayerRole.BATTER,
    battingStyle: 'Right-hand bat',
    bowlingStyle: null,
  },
  {
    name: 'Arjun Verma',
    role: PlayerRole.BATTER,
    battingStyle: 'Right-hand bat',
    bowlingStyle: null,
  },
  {
    name: 'Kabir Iyer',
    role: PlayerRole.WICKET_KEEPER,
    battingStyle: 'Right-hand bat',
    bowlingStyle: null,
  },
  {
    name: 'Dev Sharma',
    role: PlayerRole.ALL_ROUNDER,
    battingStyle: 'Left-hand bat',
    bowlingStyle: 'Slow left-arm orthodox',
  },
  {
    name: 'Vikram Nair',
    role: PlayerRole.ALL_ROUNDER,
    battingStyle: 'Right-hand bat',
    bowlingStyle: 'Right-arm medium-fast',
  },
  {
    name: 'Siddharth Rao',
    role: PlayerRole.BATTER,
    battingStyle: 'Left-hand bat',
    bowlingStyle: null,
  },
  {
    name: 'Pranav Kulkarni',
    role: PlayerRole.BOWLER,
    battingStyle: 'Right-hand bat',
    bowlingStyle: 'Right-arm fast',
  },
  {
    name: 'Harsh Patel',
    role: PlayerRole.BOWLER,
    battingStyle: 'Right-hand bat',
    bowlingStyle: 'Right-arm legbreak',
  },
];

const TEAM_B_PLAYERS: SeedPlayer[] = [
  {
    name: 'Liam Carter',
    role: PlayerRole.BATTER,
    battingStyle: 'Left-hand bat',
    bowlingStyle: null,
  },
  {
    name: 'Jack Thornton',
    role: PlayerRole.BATTER,
    battingStyle: 'Right-hand bat',
    bowlingStyle: null,
  },
  {
    name: 'Ben Harper',
    role: PlayerRole.WICKET_KEEPER,
    battingStyle: 'Left-hand bat',
    bowlingStyle: null,
  },
  {
    name: 'Noah Mitchell',
    role: PlayerRole.ALL_ROUNDER,
    battingStyle: 'Right-hand bat',
    bowlingStyle: 'Right-arm fast-medium',
  },
  {
    name: 'Ethan Brooks',
    role: PlayerRole.ALL_ROUNDER,
    battingStyle: 'Left-hand bat',
    bowlingStyle: 'Right-arm offbreak',
  },
  {
    name: 'Sam Dawson',
    role: PlayerRole.BATTER,
    battingStyle: 'Right-hand bat',
    bowlingStyle: null,
  },
  {
    name: 'Connor Reid',
    role: PlayerRole.BOWLER,
    battingStyle: 'Right-hand bat',
    bowlingStyle: 'Left-arm fast',
  },
  {
    name: 'Oliver Hayes',
    role: PlayerRole.BOWLER,
    battingStyle: 'Right-hand bat',
    bowlingStyle: 'Right-arm legbreak',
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

    // 2. Seed players idempotently using composite unique (teamId, name).
    for (const player of TEAM_A_PLAYERS) {
      await prisma.player.upsert({
        where: { teamId_name: { teamId: teamA.id, name: player.name } },
        update: {},
        create: {
          teamId: teamA.id,
          name: player.name,
          role: player.role,
          battingStyle: player.battingStyle,
          bowlingStyle: player.bowlingStyle,
        },
      });
    }

    for (const player of TEAM_B_PLAYERS) {
      await prisma.player.upsert({
        where: { teamId_name: { teamId: teamB.id, name: player.name } },
        update: {},
        create: {
          teamId: teamB.id,
          name: player.name,
          role: player.role,
          battingStyle: player.battingStyle,
          bowlingStyle: player.bowlingStyle,
        },
      });
    }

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
          status: MatchStatus.LIVE,
          currentInnings: 1,
          startedAt: new Date(),
        },
      });
    }

    // 4. Ensure initial innings record exists for demo match (no ball events in Part 2).
    await prisma.innings.upsert({
      where: {
        matchId_inningsNumber: {
          matchId: 'demo',
          inningsNumber: 1,
        },
      },
      update: {},
      create: {
        matchId: 'demo',
        inningsNumber: 1,
        battingTeamId: teamA.id,
        bowlingTeamId: teamB.id,
        totalRuns: 0,
        totalWickets: 0,
        legalBalls: 0,
        extras: 0,
        status: InningsStatus.IN_PROGRESS,
      },
    });

    // 5. Provision admin user if ADMIN_EMAIL & ADMIN_PASSWORD are provided.
    const adminResult = await seedAdmin(prisma);

    console.log(
      `Seed complete: teams=2, players=${TEAM_A_PLAYERS.length + TEAM_B_PLAYERS.length}, demoMatch=${existingDemo ? 'exists' : 'created'}, admin=${adminResult.status}`,
    );
  } finally {
    await prisma.$disconnect();
  }
}

seed().catch((error: unknown) => {
  console.error('Database seed failed:', error instanceof Error ? error.message : 'Unknown error');
  process.exit(1);
});
