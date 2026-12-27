'use client';

import type { LeaderboardEntry } from '@krikbuzz/shared';
import { useQuery } from '@tanstack/react-query';
import { motion } from 'framer-motion';
import { AlertCircle, Trophy } from 'lucide-react';
import { useState } from 'react';
import { Skeleton } from '@/components/ui/skeleton';
import { cn } from '@/lib/cn';
import { fetchGlobalLeaderboard, fetchMatchLeaderboard } from '@/services/leaderboard';
import { useAuthStore } from '@/store/auth.store';

function AvatarChip({ entry }: { entry: LeaderboardEntry }) {
  const initials = entry.displayName
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? '')
    .join('');

  return (
    <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-border-strong bg-surface-elevated font-mono text-xs font-semibold text-pitch">
      {initials || '?'}
    </span>
  );
}

export function LeaderboardView() {
  const { user } = useAuthStore();
  const [scope, setScope] = useState<'global' | 'demo'>('global');

  const { data, isPending, isError, error } = useQuery({
    queryKey: scope === 'global' ? ['global-leaderboard'] : ['match-leaderboard', 'demo'],
    queryFn: () =>
      scope === 'global'
        ? fetchGlobalLeaderboard({ limit: 50, offset: 0 })
        : fetchMatchLeaderboard('demo', { limit: 50, offset: 0 }),
    staleTime: 10_000,
  });

  const entries = data?.entries ?? [];
  const topThree = entries.slice(0, 3);

  return (
    <motion.section
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.25 }}
      className="mx-auto w-full max-w-6xl px-4 py-10 sm:px-6 lg:px-8"
    >
      <div className="mb-8 flex flex-wrap items-end justify-between gap-4 border-b border-border-subtle pb-6">
        <div>
          <p className="font-mono text-xs uppercase tracking-wider text-pitch">Rankings</p>
          <h1 className="mt-1.5 text-3xl font-semibold tracking-tight text-text-primary">
            Leaderboard
          </h1>
          <p className="mt-1 text-sm text-text-secondary">
            Official competition rankings computed from scored over predictions.
          </p>
        </div>

        <div className="inline-flex rounded-md border border-border-subtle bg-surface p-1">
          <button
            type="button"
            onClick={() => setScope('global')}
            className={cn(
              'rounded px-3 py-1.5 font-mono text-xs transition-colors',
              scope === 'global'
                ? 'bg-surface-elevated text-pitch'
                : 'text-text-secondary hover:text-text-primary',
            )}
          >
            Global
          </button>
          <button
            type="button"
            onClick={() => setScope('demo')}
            className={cn(
              'rounded px-3 py-1.5 font-mono text-xs transition-colors',
              scope === 'demo'
                ? 'bg-surface-elevated text-pitch'
                : 'text-text-secondary hover:text-text-primary',
            )}
          >
            Demo Match
          </button>
        </div>
      </div>

      {isPending ? (
        <div className="space-y-4">
          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            <Skeleton className="h-32" />
            <Skeleton className="h-32" />
            <Skeleton className="h-32" />
          </div>
          <Skeleton className="h-64 w-full" />
        </div>
      ) : isError ? (
        <div className="rounded-lg border border-red-500/40 bg-red-950/30 p-6 text-sm text-red-200">
          <div className="flex items-center gap-2 font-medium">
            <AlertCircle className="h-4 w-4" strokeWidth={1.75} />
            Unable to load leaderboard
          </div>
          <p className="mt-1.5 text-red-200/80">
            {error instanceof Error ? error.message : 'Request failed.'}
          </p>
        </div>
      ) : entries.length === 0 ? (
        <div className="rounded-lg border border-border-subtle bg-surface p-12 text-center">
          <Trophy className="mx-auto h-9 w-9 text-text-muted" strokeWidth={1.5} />
          <p className="mt-3 text-sm text-text-secondary">
            No scored predictions yet. Submit a prediction on the live demo match to claim rank #1.
          </p>
        </div>
      ) : (
        <div className="space-y-6">
          {/* Top 3 Highlight Cards */}
          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            {topThree.map((entry) => (
              <div
                key={entry.userId}
                className={cn(
                  'rounded-lg border bg-surface p-5',
                  entry.rank === 1 ? 'border-pitch/50 bg-pitch-soft/15' : 'border-border-subtle',
                )}
              >
                <div className="flex items-center justify-between">
                  <span className="font-mono text-xs uppercase text-text-muted">
                    Rank #{entry.rank}
                  </span>
                  <Trophy
                    className={cn('h-4 w-4', entry.rank === 1 ? 'text-pitch' : 'text-text-muted')}
                    strokeWidth={1.75}
                  />
                </div>
                <div className="mt-4 flex items-center gap-3">
                  <AvatarChip entry={entry} />
                  <div className="min-w-0">
                    <p className="truncate font-semibold text-text-primary">{entry.displayName}</p>
                    <p className="font-mono text-xs text-text-muted">
                      {entry.exactPredictions} exact &middot; {entry.accuracy.toFixed(1)}% accuracy
                    </p>
                  </div>
                </div>
                <p className="mt-4 font-mono text-2xl font-semibold tabular-nums text-pitch">
                  {entry.totalPoints}{' '}
                  <span className="text-xs font-normal text-text-muted">pts</span>
                </p>
              </div>
            ))}
          </div>

          {data?.currentUserEntry ? (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-pitch/40 bg-pitch-soft/20 px-5 py-3 text-sm">
              <span>
                Your position:{' '}
                <strong className="font-mono text-pitch">#{data.currentUserEntry.rank}</strong> (
                {data.currentUserEntry.displayName})
              </span>
              <span className="font-mono text-xs tabular-nums text-text-secondary">
                {data.currentUserEntry.totalPoints} pts &middot;{' '}
                {data.currentUserEntry.exactPredictions} exact &middot;{' '}
                {data.currentUserEntry.accuracy.toFixed(1)}% accuracy
              </span>
            </div>
          ) : null}

          {/* Ranked Table */}
          <div className="overflow-x-auto rounded-lg border border-border-subtle bg-surface">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-border-subtle font-mono text-[11px] uppercase text-text-muted">
                  <th className="px-5 py-3">Rank</th>
                  <th className="px-3 py-3">Fan</th>
                  <th className="px-3 py-3 text-right">Points</th>
                  <th className="px-3 py-3 text-right">Exact</th>
                  <th className="px-3 py-3 text-right">Adjacent</th>
                  <th className="px-3 py-3 text-right">Scored</th>
                  <th className="px-5 py-3 text-right">Accuracy</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border-subtle/70">
                {entries.map((entry) => {
                  const isSelf = user?.id === entry.userId;
                  return (
                    <tr key={entry.userId} className={isSelf ? 'bg-pitch-soft/15' : undefined}>
                      <td className="px-5 py-3 font-mono text-sm font-semibold tabular-nums text-text-primary">
                        #{entry.rank}
                      </td>
                      <td className="px-3 py-3">
                        <div className="flex items-center gap-2.5">
                          <AvatarChip entry={entry} />
                          <span className="font-medium text-text-primary">
                            {entry.displayName}
                            {isSelf ? (
                              <span className="ml-2 font-mono text-[10px] uppercase text-pitch">
                                you
                              </span>
                            ) : null}
                          </span>
                        </div>
                      </td>
                      <td className="px-3 py-3 text-right font-mono tabular-nums font-semibold text-pitch">
                        {entry.totalPoints}
                      </td>
                      <td className="px-3 py-3 text-right font-mono tabular-nums text-text-secondary">
                        {entry.exactPredictions}
                      </td>
                      <td className="px-3 py-3 text-right font-mono tabular-nums text-text-secondary">
                        {entry.adjacentPredictions}
                      </td>
                      <td className="px-3 py-3 text-right font-mono tabular-nums text-text-secondary">
                        {entry.totalPredictions}
                      </td>
                      <td className="px-5 py-3 text-right font-mono tabular-nums text-text-secondary">
                        {entry.accuracy.toFixed(1)}%
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </motion.section>
  );
}
