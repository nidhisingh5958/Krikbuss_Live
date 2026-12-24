import type { LeaderboardEntry, LeaderboardResponse } from '@krikbuzz/shared';
import { logger } from '../../config/logger.js';
import { prisma } from '../../infrastructure/prisma.js';
import { getRedisClient } from '../../infrastructure/redis.js';
import { AppError } from '../../utils/AppError.js';
import { queryRankedAggregates } from './leaderboard.repository.js';

const LEADERBOARD_CACHE_TTL_SECONDS = 30;
const GLOBAL_CACHE_KEY = 'leaderboard:global';

function matchCacheKey(matchId: string, cycleId: string | null): string {
  return `leaderboard:match:${matchId}:${cycleId ?? 'all'}`;
}

async function readCache(key: string): Promise<LeaderboardEntry[] | null> {
  try {
    const redis = getRedisClient();
    if (redis.status === 'wait') {
      await redis.connect();
    }
    const raw = await redis.get(key);
    if (!raw) return null;
    return JSON.parse(raw) as LeaderboardEntry[];
  } catch {
    return null;
  }
}

async function writeCache(key: string, entries: LeaderboardEntry[]): Promise<void> {
  try {
    const redis = getRedisClient();
    if (redis.status === 'wait') {
      await redis.connect();
    }
    await redis.set(key, JSON.stringify(entries), 'EX', LEADERBOARD_CACHE_TTL_SECONDS);
  } catch (error) {
    logger.warn(
      { err: error instanceof Error ? error.message : 'Unknown error', key },
      'Unable to write leaderboard cache in Redis',
    );
  }
}

export async function invalidateLeaderboardCache(
  matchId: string,
  cycleId?: string | null,
): Promise<void> {
  try {
    const redis = getRedisClient();
    if (redis.status === 'wait') {
      await redis.connect();
    }
    const keys = [GLOBAL_CACHE_KEY, matchCacheKey(matchId, null)];
    if (cycleId) {
      keys.push(matchCacheKey(matchId, cycleId));
    }
    await redis.del(...keys);
  } catch (error) {
    logger.warn(
      { err: error instanceof Error ? error.message : 'Unknown error', matchId },
      'Unable to invalidate leaderboard cache in Redis',
    );
  }
}

export async function getMatchLeaderboard(params: {
  matchId: string;
  cycleId?: string;
  limit: number;
  offset: number;
  currentUserId: string | null;
}): Promise<LeaderboardResponse> {
  const match = await prisma.match.findUnique({
    where: { id: params.matchId },
    select: { id: true, activeCycleNumber: true },
  });

  if (!match) {
    throw new AppError(`Match not found: ${params.matchId}`, {
      statusCode: 404,
      code: 'MATCH_NOT_FOUND',
    });
  }

  // Default to the active cycle when cycleId is omitted (especially important for `demo`).
  let resolvedCycleId: string | null = params.cycleId ?? null;
  if (!resolvedCycleId) {
    const activeCycle = await prisma.matchCycle.findUnique({
      where: {
        matchId_cycleNumber: {
          matchId: match.id,
          cycleNumber: match.activeCycleNumber,
        },
      },
      select: { id: true },
    });
    resolvedCycleId = activeCycle?.id ?? null;
  }

  const key = matchCacheKey(match.id, resolvedCycleId);
  let ranked = await readCache(key);
  if (!ranked) {
    ranked = await queryRankedAggregates({ matchId: match.id, cycleId: resolvedCycleId });
    await writeCache(key, ranked);
  }

  const entries = ranked.slice(params.offset, params.offset + params.limit);
  const currentUserEntry = params.currentUserId
    ? (ranked.find((e) => e.userId === params.currentUserId) ?? null)
    : null;

  return {
    scope: 'match',
    matchId: match.id,
    cycleId: resolvedCycleId,
    period: 'all',
    total: ranked.length,
    limit: params.limit,
    offset: params.offset,
    entries,
    currentUserEntry,
    updatedAt: new Date().toISOString(),
  };
}

export async function getGlobalLeaderboard(params: {
  limit: number;
  offset: number;
  currentUserId: string | null;
}): Promise<LeaderboardResponse> {
  let ranked = await readCache(GLOBAL_CACHE_KEY);
  if (!ranked) {
    ranked = await queryRankedAggregates({});
    await writeCache(GLOBAL_CACHE_KEY, ranked);
  }

  const entries = ranked.slice(params.offset, params.offset + params.limit);
  const currentUserEntry = params.currentUserId
    ? (ranked.find((e) => e.userId === params.currentUserId) ?? null)
    : null;

  return {
    scope: 'global',
    period: 'all',
    total: ranked.length,
    limit: params.limit,
    offset: params.offset,
    entries,
    currentUserEntry,
    updatedAt: new Date().toISOString(),
  };
}
