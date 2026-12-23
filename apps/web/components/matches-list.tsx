'use client';

import { useQuery } from '@tanstack/react-query';
import { motion } from 'framer-motion';
import { AlertCircle, ArrowRight, Loader2, Radio } from 'lucide-react';
import Link from 'next/link';
import { cn } from '@/lib/cn';
import { fetchMatches } from '@/services/matches';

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

export function MatchesList() {
  const { data, isPending, isError, error, refetch } = useQuery({
    queryKey: ['matches'],
    queryFn: fetchMatches,
    refetchInterval: 2500,
    staleTime: 1000,
  });

  if (isPending) {
    return (
      <div className="mx-auto flex max-w-6xl items-center justify-center px-4 py-20 text-sm text-text-secondary">
        <Loader2 className="mr-2 h-4 w-4 animate-spin text-pitch" strokeWidth={2} />
        Loading matches...
      </div>
    );
  }

  if (isError) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-16">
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
      </div>
    );
  }

  const matches = data?.matches ?? [];

  return (
    <motion.section
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.25, ease: [0.22, 1, 0.36, 1] }}
      className="mx-auto w-full max-w-6xl px-4 py-10 sm:px-6 lg:px-8"
    >
      <div className="mb-8 flex flex-wrap items-end justify-between gap-4 border-b border-border-subtle pb-6">
        <div>
          <p className="font-mono text-xs uppercase tracking-wider text-pitch">Match Center</p>
          <h1 className="mt-1.5 text-3xl font-semibold tracking-tight text-text-primary">
            Matches
          </h1>
          <p className="mt-1 text-sm text-text-secondary">
            Live fixtures powered by the Krikbuzz scoring engine. Auto-refreshes every 2.5s.
          </p>
        </div>
        <span className="inline-flex items-center gap-2 rounded-md border border-border-subtle bg-surface px-3 py-1.5 font-mono text-xs text-text-secondary">
          <Radio className="h-3.5 w-3.5 text-pitch" strokeWidth={1.75} />
          {matches.length} active fixture{matches.length === 1 ? '' : 's'}
        </span>
      </div>

      {matches.length === 0 ? (
        <div className="rounded-lg border border-border-subtle bg-surface p-10 text-center text-sm text-text-secondary">
          No matches are currently available. Seed the demo match with{' '}
          <code className="font-mono text-text-primary">pnpm db:seed</code>.
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {matches.map((match) => {
            const badge = statusBadge(match.status);
            return (
              <Link
                key={match.id}
                href={`/matches/${match.id}`}
                className="group flex flex-col justify-between rounded-lg border border-border-subtle bg-surface p-6 transition-colors hover:border-border-strong hover:bg-surface-elevated"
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
                      {match.matchType} &middot; {match.maxOvers} ov &middot; Cycle #
                      {match.activeCycleNumber}
                    </span>
                  </div>

                  <h2 className="mt-4 text-lg font-semibold tracking-tight text-text-primary">
                    {match.teamA.name} vs {match.teamB.name}
                  </h2>
                  <p className="mt-0.5 text-xs text-text-muted">{match.venue}</p>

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
                    Open scoreboard
                    <ArrowRight
                      className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5"
                      strokeWidth={1.75}
                    />
                  </span>
                </div>
              </Link>
            );
          })}
        </div>
      )}
    </motion.section>
  );
}
