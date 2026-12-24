import { PredictionStatus, Prisma } from '@prisma/client';
import { prisma } from '../../infrastructure/prisma.js';
import type { LeaderboardEntry, RawUserAggregate } from './leaderboard.types.js';

/**
 * Pure competition-ranking helper (`1, 2, 2, 4`).
 * Orders by:
 *   1. totalPoints DESC
 *   2. exactPredictions DESC
 *   3. totalPredictions DESC
 *   4. userId ASC (deterministic stable tie-breaker)
 */
export function computeCompetitionRankings(rows: RawUserAggregate[]): LeaderboardEntry[] {
  const sorted = [...rows].sort((a, b) => {
    if (b.totalPoints !== a.totalPoints) return b.totalPoints - a.totalPoints;
    if (b.exactPredictions !== a.exactPredictions) return b.exactPredictions - a.exactPredictions;
    if (b.totalPredictions !== a.totalPredictions) return b.totalPredictions - a.totalPredictions;
    return a.userId.localeCompare(b.userId);
  });

  const entries: LeaderboardEntry[] = [];

  for (let i = 0; i < sorted.length; i++) {
    const current = sorted[i]!;
    const prev = i > 0 ? sorted[i - 1]! : null;

    const isTie =
      prev !== null &&
      prev.totalPoints === current.totalPoints &&
      prev.exactPredictions === current.exactPredictions &&
      prev.totalPredictions === current.totalPredictions;

    const rank = isTie ? entries[i - 1]!.rank : i + 1;
    const accuracy =
      current.totalPredictions > 0
        ? Math.round((current.exactPredictions / current.totalPredictions) * 10000) / 100
        : 0;

    entries.push({
      rank,
      userId: current.userId,
      displayName: current.displayName,
      avatarUrl: current.avatarUrl,
      totalPoints: current.totalPoints,
      exactPredictions: current.exactPredictions,
      adjacentPredictions: current.adjacentPredictions,
      correctPredictions: current.exactPredictions + current.adjacentPredictions,
      totalPredictions: current.totalPredictions,
      accuracy,
    });
  }

  return entries;
}

export async function queryRankedAggregates(params: {
  matchId?: string;
  cycleId?: string | null;
}): Promise<LeaderboardEntry[]> {
  const { matchId, cycleId } = params;

  const whereMatch = matchId ? Prisma.sql`AND p.match_id = ${matchId}` : Prisma.empty;
  const whereCycle = cycleId ? Prisma.sql`AND p.cycle_id = ${cycleId}::uuid` : Prisma.empty;

  const rows = await prisma.$queryRaw<
    Array<{
      user_id: string;
      name: string;
      avatar_url: string | null;
      total_points: bigint | number;
      exact_predictions: bigint | number;
      adjacent_predictions: bigint | number;
      total_predictions: bigint | number;
    }>
  >(Prisma.sql`
    SELECT
      p.user_id,
      u.name,
      u.avatar_url,
      COALESCE(SUM(p.points), 0) AS total_points,
      COUNT(*) FILTER (WHERE p.points = 10) AS exact_predictions,
      COUNT(*) FILTER (WHERE p.points = 3) AS adjacent_predictions,
      COUNT(*) AS total_predictions
    FROM predictions p
    INNER JOIN users u ON u.id = p.user_id
    WHERE p.status = ${PredictionStatus.SCORED}::"PredictionStatus"
      ${whereMatch}
      ${whereCycle}
    GROUP BY p.user_id, u.name, u.avatar_url
  `);

  const mapped: RawUserAggregate[] = rows.map((row) => ({
    userId: row.user_id,
    displayName: row.name,
    avatarUrl: row.avatar_url,
    totalPoints: Number(row.total_points),
    exactPredictions: Number(row.exact_predictions),
    adjacentPredictions: Number(row.adjacent_predictions),
    totalPredictions: Number(row.total_predictions),
  }));

  return computeCompetitionRankings(mapped);
}
