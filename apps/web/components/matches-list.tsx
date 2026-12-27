'use client';

import type { MatchListItem, MatchStatus } from '@krikbuzz/shared';
import { useQuery } from '@tanstack/react-query';
import { motion } from 'framer-motion';
import { AlertCircle, ArrowRight, Radio, Search } from 'lucide-react';
import Link from 'next/link';
import { useMemo, useState } from 'react';
import { MatchCardSkeleton } from '@/components/ui/skeleton';
import { TeamCrest } from '@/components/ui/team-crest';
import { cn } from '@/lib/cn';
import { fetchMatches } from '@/services/matches';

const STATUS_FILTERS: Array<{ value: MatchStatus | 'ALL'; label: string }> = [
  { value: 'ALL', label: 'All' },
  { value: 'LIVE', label: 'Live' },
  { value: 'INNINGS_BREAK', label: 'Innings break' },
  { value: 'COMPLETED', label: 'Completed' },
  { value: 'UPCOMING', label: 'Upcoming' },
];

function statusBadge(status: string): { label: string; className: string; pulse: boolean } {
  switch (status) {
    case 'LIVE':
      return {
        label: 'LIVE',
        className: 'border-pitch/50 bg-pitch-soft/60 text-pitch',
        pulse: true,
      };
    case 'INNINGS_BREAK':
      return {
        label: 'INNINGS BREAK',
        className: 'border-amber-500/40 bg-amber-950/40 text-amber-300',
        pulse: false,
      };
    case 'COMPLETED':
      return {
        label: 'COMPLETED',
        className: 'border-border-strong bg-surface-elevated text-text-secondary',
        pulse: false,
      };
    default:
      return {
        label: status,
        className: 'border-border-subtle bg-surface-elevated text-text-muted',
        pulse: false,
      };
  }
}

function MatchCard({ match, featured = false }: { match: MatchListItem; featured?: boolean }) {
  const badge = statusBadge(match.status);
  return (
    <Link
      href={`/matches/${match.id}`}
      className={cn(
        'group flex flex-col justify-between rounded-lg border bg-surface p-6 transition-colors hover:border-border-strong hover:bg-surface-elevated',
        featured ? 'border-pitch/40 md:col-span-2' : 'border-border-subtle',
      )}
    >
      <div>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span
            className={cn(
              'inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 font-mono text-[11px] font-medium',
              badge.className,
            )}
          >
            {badge.pulse ? (
              <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-pitch" />
            ) : null}
            {badge.label}
          </span>
          <span className="font-mono text-xs text-text-muted">
            {match.matchType} &middot; {match.maxOvers} ov &middot; Cycle #{match.activeCycleNumber}
          </span>
        </div>

        <div className="mt-4 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="flex items-center -space-x-1.5">
              <TeamCrest shortName={match.teamA.shortName} size={featured ? 'lg' : 'md'} accent />
              <TeamCrest shortName={match.teamB.shortName} size={featured ? 'lg' : 'md'} />
            </div>
            <div>
              <h2
                className={cn(
                  'font-semibold tracking-tight text-text-primary',
                  featured ? 'text-xl' : 'text-lg',
                )}
              >
                {match.teamA.name} vs {match.teamB.name}
              </h2>
              <p className="mt-0.5 text-xs text-text-muted">{match.venue}</p>
            </div>
          </div>
        </div>

        {match.score ? (
          <div className="mt-5 flex items-baseline justify-between rounded-md border border-border-subtle bg-canvas px-4 py-3">
            <div>
              <p className="font-mono text-xs text-text-muted">
                {match.score.battingTeamShortName} &middot; Innings {match.currentInnings}
              </p>
              <p className="mt-0.5 font-mono text-2xl font-semibold tabular-nums text-text-primary">
                {match.score.runs}/{match.score.wickets}
                <span className="ml-2 text-sm font-normal text-text-secondary">
                  ({match.score.overs} ov)
                </span>
              </p>
            </div>
            <div className="text-right font-mono text-xs text-text-secondary">
              <p className="text-text-muted">CRR</p>
              <p className="mt-0.5 text-sm font-medium tabular-nums text-text-primary">
                {match.score.runRate.toFixed(2)}
              </p>
            </div>
          </div>
        ) : (
          <p className="mt-5 rounded-md border border-border-subtle bg-canvas px-4 py-3 text-sm text-text-muted">
            Awaiting first delivery.
          </p>
        )}

        {match.inningsSummaries.length > 0 ? (
          <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 font-mono text-xs text-text-secondary">
            {match.inningsSummaries.map((inn) => (
              <span key={inn.inningsNumber} className="tabular-nums">
                {inn.battingTeamShortName}: {inn.runs}/{inn.wickets} ({inn.overs})
              </span>
            ))}
          </div>
        ) : null}

        {match.resultSummary ? (
          <p className="mt-3 text-sm font-medium text-pitch">{match.resultSummary}</p>
        ) : null}
      </div>

      <div className="mt-5 flex items-center justify-between border-t border-border-subtle pt-4 text-xs">
        <span className="font-mono text-text-muted">ID: {match.id}</span>
        <span className="inline-flex items-center gap-1 font-medium text-pitch">
          Open match centre
          <ArrowRight
            className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5"
            strokeWidth={1.75}
          />
        </span>
      </div>
    </Link>
  );
}

export function MatchesList() {
  const [statusFilter, setStatusFilter] = useState<MatchStatus | 'ALL'>('ALL');
  const [searchQuery, setSearchQuery] = useState('');

  const { data, isPending, isError, error, refetch } = useQuery({
    queryKey: ['matches'],
    queryFn: fetchMatches,
    refetchInterval: 5_000,
    staleTime: 2_000,
  });

  const allMatches = data?.matches ?? [];

  const filteredMatches = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return allMatches.filter((m) => {
      if (statusFilter !== 'ALL' && m.status !== statusFilter) {
        return false;
      }
      if (!q) return true;
      return (
        m.title.toLowerCase().includes(q) ||
        m.teamA.name.toLowerCase().includes(q) ||
        m.teamB.name.toLowerCase().includes(q) ||
        m.teamA.shortName.toLowerCase().includes(q) ||
        m.teamB.shortName.toLowerCase().includes(q) ||
        m.venue.toLowerCase().includes(q)
      );
    });
  }, [allMatches, statusFilter, searchQuery]);

  return (
    <motion.section
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.25, ease: [0.22, 1, 0.36, 1] }}
      className="mx-auto w-full max-w-6xl px-4 py-10 sm:px-6 lg:px-8"
    >
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4 border-b border-border-subtle pb-6">
        <div>
          <h1 className="text-3xl font-semibold tracking-tight text-text-primary">Matches</h1>
          <p className="mt-1 text-sm text-text-secondary">
            Live and recent fixtures powered by the Krikbuzz scoring engine.
          </p>
        </div>
        <span className="inline-flex items-center gap-2 rounded-md border border-border-subtle bg-surface px-3 py-1.5 font-mono text-xs text-text-secondary">
          <Radio className="h-3.5 w-3.5 text-pitch" strokeWidth={1.75} />
          {allMatches.length} fixture{allMatches.length === 1 ? '' : 's'}
        </span>
      </div>

      {/* Search & Status Filters */}
      <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative w-full sm:max-w-xs">
          <label htmlFor="matches-search" className="sr-only">
            Search matches by team or venue
          </label>
          <Search
            className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-text-muted"
            strokeWidth={1.75}
          />
          <input
            id="matches-search"
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search team or venue..."
            className="w-full rounded-md border border-border-subtle bg-surface py-2 pl-9 pr-3 text-sm text-text-primary placeholder:text-text-muted focus:border-pitch focus:outline-none"
          />
        </div>

        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filter matches by status">
          {STATUS_FILTERS.map((filter) => (
            <button
              key={filter.value}
              type="button"
              onClick={() => setStatusFilter(filter.value)}
              aria-pressed={statusFilter === filter.value}
              className={cn(
                'rounded-md border px-2.5 py-1.5 font-mono text-xs transition-colors',
                statusFilter === filter.value
                  ? 'border-pitch/50 bg-pitch-soft/45 text-pitch'
                  : 'border-border-subtle bg-surface text-text-secondary hover:text-text-primary',
              )}
            >
              {filter.label}
            </button>
          ))}
        </div>
      </div>

      {isPending ? (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <MatchCardSkeleton />
          <MatchCardSkeleton />
        </div>
      ) : isError ? (
        <div className="rounded-lg border border-red-500/40 bg-red-950/30 p-6 text-sm text-red-200">
          <div className="flex items-center gap-2 font-medium">
            <AlertCircle className="h-4 w-4" strokeWidth={1.75} />
            Unable to load matches
          </div>
          <p className="mt-2 text-red-200/80">
            {error instanceof Error ? error.message : 'The API could not be reached.'}
          </p>
          <button
            type="button"
            onClick={() => void refetch()}
            className="mt-4 rounded-md border border-red-400/40 px-3 py-1.5 text-xs font-medium hover:bg-red-900/30"
          >
            Retry
          </button>
        </div>
      ) : filteredMatches.length === 0 ? (
        <div className="rounded-lg border border-border-subtle bg-surface p-10 text-center text-sm text-text-secondary">
          {allMatches.length === 0 ? (
            <>
              No matches are currently available. Seed the demo match with{' '}
              <code className="font-mono text-text-primary">pnpm db:seed</code>.
            </>
          ) : (
            <div className="space-y-3">
              <p>No matches match your current search or status filter.</p>
              <button
                type="button"
                onClick={() => {
                  setStatusFilter('ALL');
                  setSearchQuery('');
                }}
                className="rounded-md border border-border-strong bg-surface-elevated px-3 py-1.5 text-xs font-medium text-text-primary hover:bg-canvas"
              >
                Clear filters
              </button>
            </div>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {filteredMatches.map((match, index) => (
            <MatchCard
              key={match.id}
              match={match}
              featured={index === 0 && match.status === 'LIVE' && filteredMatches.length > 1}
            />
          ))}
        </div>
      )}
    </motion.section>
  );
}
