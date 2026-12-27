'use client';

import type { MatchListItem } from '@krikbuzz/shared';
import { useQuery } from '@tanstack/react-query';
import { motion } from 'framer-motion';
import {
  AlertCircle,
  ArrowRight,
  Layers,
  MessageSquare,
  Radio,
  Sparkles,
  Trophy,
} from 'lucide-react';
import Link from 'next/link';
import { MatchCardSkeleton, Skeleton } from '@/components/ui/skeleton';
import { TeamCrest } from '@/components/ui/team-crest';
import { cn } from '@/lib/cn';
import { fetchGlobalLeaderboard } from '@/services/leaderboard';
import { fetchMatches } from '@/services/matches';

function matchStatusMeta(status: string): { label: string; className: string; pulse: boolean } {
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

function FeaturedMatchCard({ match }: { match: MatchListItem }) {
  const badge = matchStatusMeta(match.status);
  return (
    <Link
      href={`/matches/${match.id}`}
      className="group block rounded-lg border border-border-subtle bg-surface p-6 transition-colors hover:border-border-strong hover:bg-surface-elevated sm:p-7"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span
          className={cn(
            'inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 font-mono text-[11px] font-medium',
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

      <div className="mt-5 flex items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <TeamCrest shortName={match.teamA.shortName} size="lg" accent />
          <TeamCrest shortName={match.teamB.shortName} size="lg" />
        </div>
        {match.score ? (
          <div className="text-right">
            <p className="font-mono text-xs text-text-muted">
              {match.score.battingTeamShortName} &middot; Inn {match.currentInnings}
            </p>
            <p className="font-mono text-3xl font-semibold tabular-nums text-text-primary sm:text-4xl">
              {match.score.runs}/{match.score.wickets}
            </p>
            <p className="font-mono text-xs tabular-nums text-text-secondary">
              ({match.score.overs} ov) &middot; CRR {match.score.runRate.toFixed(2)}
            </p>
          </div>
        ) : (
          <p className="font-mono text-xs text-text-muted">Waiting for toss &amp; ball 1</p>
        )}
      </div>

      <div className="mt-5 border-t border-border-subtle pt-4">
        <h2 className="text-lg font-semibold tracking-tight text-text-primary">
          {match.teamA.name} vs {match.teamB.name}
        </h2>
        <p className="mt-0.5 text-xs text-text-secondary">{match.venue}</p>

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
          <p className="mt-2.5 text-sm font-medium text-pitch">{match.resultSummary}</p>
        ) : null}

        <div className="mt-4 flex items-center justify-end text-xs font-medium text-pitch">
          <span className="inline-flex items-center gap-1.5">
            Open match centre
            <ArrowRight
              className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5"
              strokeWidth={1.75}
            />
          </span>
        </div>
      </div>
    </Link>
  );
}

export function HomeOverview() {
  const matchesQuery = useQuery({
    queryKey: ['matches'],
    queryFn: fetchMatches,
    staleTime: 10_000,
    refetchInterval: 10_000,
  });

  const leaderboardQuery = useQuery({
    queryKey: ['global-leaderboard'],
    queryFn: () => fetchGlobalLeaderboard({ limit: 5, offset: 0 }),
    staleTime: 30_000,
  });

  const matches = matchesQuery.data?.matches ?? [];
  const featured = matches.find((m) => m.status === 'LIVE') ?? matches[0] ?? null;
  const otherMatches = featured ? matches.filter((m) => m.id !== featured.id) : [];
  const leaders = leaderboardQuery.data?.entries ?? [];

  return (
    <div className="mx-auto w-full max-w-7xl px-4 py-10 sm:px-6 lg:px-8 lg:py-14">
      {/* Compact Split Hero */}
      <motion.section
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.26, ease: [0.22, 1, 0.36, 1] }}
        className="grid grid-cols-1 items-center gap-8 border-b border-border-subtle pb-12 lg:grid-cols-12"
      >
        <div className="lg:col-span-6">
          <span className="inline-flex items-center gap-2 rounded-md border border-pitch/40 bg-pitch-soft/40 px-2.5 py-1 font-mono text-[11px] font-medium text-pitch">
            <Radio className="h-3.5 w-3.5" strokeWidth={1.75} />
            Real-time match centre
          </span>
          <h1 className="mt-5 text-4xl font-semibold tracking-tight text-text-primary sm:text-5xl lg:text-[54px] lg:leading-[1.06]">
            Every ball. Every moment. Every insight.
          </h1>
          <p className="mt-4 max-w-[48ch] text-base leading-relaxed text-text-secondary">
            Follow the action live, predict what happens next, and experience cricket with an
            AI-powered companion.
          </p>
          <div className="mt-7 flex flex-wrap items-center gap-3">
            <Link
              href={featured ? `/matches/${featured.id}` : '/matches'}
              className="inline-flex items-center gap-2 whitespace-nowrap rounded-md bg-pitch px-5 py-2.5 text-sm font-medium text-canvas transition-opacity hover:opacity-90 active:scale-[0.98]"
            >
              Watch Live Match
              <ArrowRight className="h-4 w-4" strokeWidth={1.75} />
            </Link>
            <Link
              href="/predictions"
              className="inline-flex items-center gap-2 whitespace-nowrap rounded-md border border-border-strong bg-surface px-4 py-2.5 text-sm font-medium text-text-primary transition-colors hover:bg-surface-elevated"
            >
              <Layers className="h-4 w-4 text-pitch" strokeWidth={1.75} />
              Predictions
            </Link>
          </div>
        </div>

        <div className="lg:col-span-6">
          {matchesQuery.isPending ? (
            <MatchCardSkeleton />
          ) : matchesQuery.isError ? (
            <div className="rounded-lg border border-red-500/40 bg-red-950/30 p-6 text-sm text-red-200">
              <div className="flex items-center gap-2 font-medium">
                <AlertCircle className="h-4 w-4" strokeWidth={1.75} />
                Unable to reach live match feed
              </div>
              <p className="mt-2 text-xs text-red-200/80">
                Start the API server to load live scores and fixtures.
              </p>
              <button
                type="button"
                onClick={() => void matchesQuery.refetch()}
                className="mt-4 rounded-md border border-red-400/40 px-3 py-1.5 text-xs font-medium hover:bg-red-900/30"
              >
                Retry
              </button>
            </div>
          ) : featured ? (
            <FeaturedMatchCard match={featured} />
          ) : (
            <div className="rounded-lg border border-border-subtle bg-surface p-8 text-center">
              <Radio className="mx-auto h-8 w-8 text-text-muted" strokeWidth={1.5} />
              <p className="mt-3 text-sm font-medium text-text-primary">No live fixtures yet</p>
              <p className="mt-1 text-xs text-text-secondary">
                Once matches are available, live scores appear here automatically.
              </p>
            </div>
          )}
        </div>
      </motion.section>

      {/* Other Fixtures (only rendered when API provides more than 1 match) */}
      {otherMatches.length > 0 ? (
        <section className="border-b border-border-subtle py-10">
          <div className="mb-5 flex items-center justify-between gap-4">
            <h2 className="text-xl font-semibold tracking-tight text-text-primary">More matches</h2>
            <Link href="/matches" className="text-xs font-medium text-pitch hover:underline">
              View all
            </Link>
          </div>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
            {otherMatches.map((m) => (
              <FeaturedMatchCard key={m.id} match={m} />
            ))}
          </div>
        </section>
      ) : null}

      {/* Leaderboard Preview + Ask the Match + Fan Zone */}
      <section className="grid grid-cols-1 gap-6 pt-10 lg:grid-cols-12">
        <div className="rounded-lg border border-border-subtle bg-surface p-6 lg:col-span-7">
          <div className="flex items-center justify-between gap-3 border-b border-border-subtle pb-4">
            <div className="flex items-center gap-2">
              <Trophy className="h-4 w-4 text-pitch" strokeWidth={1.75} />
              <h2 className="text-base font-semibold text-text-primary">Prediction leaders</h2>
            </div>
            <Link href="/leaderboard" className="text-xs font-medium text-pitch hover:underline">
              Full leaderboard
            </Link>
          </div>

          {leaderboardQuery.isPending ? (
            <div className="mt-4 space-y-3">
              <Skeleton className="h-10 w-full" />
              <Skeleton className="h-10 w-full" />
              <Skeleton className="h-10 w-full" />
            </div>
          ) : leaders.length === 0 ? (
            <div className="py-10 text-center">
              <p className="text-sm text-text-secondary">
                No scored predictions yet. Predict the next over to claim #1.
              </p>
              <Link
                href={featured ? `/matches/${featured.id}` : '/matches'}
                className="mt-4 inline-flex items-center gap-1.5 rounded-md border border-pitch/45 bg-pitch-soft/30 px-3.5 py-2 text-xs font-medium text-pitch hover:bg-pitch-soft/50"
              >
                Make a prediction
                <ArrowRight className="h-3.5 w-3.5" strokeWidth={1.75} />
              </Link>
            </div>
          ) : (
            <ul className="mt-2 divide-y divide-border-subtle/70">
              {leaders.map((entry) => (
                <li key={entry.userId} className="flex items-center justify-between gap-3 py-3">
                  <div className="flex min-w-0 items-center gap-3">
                    <span className="w-7 font-mono text-xs font-semibold tabular-nums text-text-muted">
                      #{entry.rank}
                    </span>
                    <span className="truncate text-sm font-medium text-text-primary">
                      {entry.displayName}
                    </span>
                  </div>
                  <div className="flex items-center gap-4 font-mono text-xs tabular-nums">
                    <span className="hidden text-text-muted sm:inline">
                      {entry.exactPredictions} exact
                    </span>
                    <span className="font-semibold text-pitch">{entry.totalPoints} pts</span>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="flex flex-col gap-4 lg:col-span-5">
          <div className="rounded-lg border border-border-subtle bg-surface p-6">
            <div className="flex items-center gap-2 text-pitch">
              <Sparkles className="h-4 w-4" strokeWidth={1.75} />
              <h2 className="text-base font-semibold text-text-primary">Ask the Match</h2>
            </div>
            <p className="mt-2 text-sm leading-relaxed text-text-secondary">
              Ask natural-language questions about the live scorecard, run rate, boundaries, or
              previous over — answered strictly from recorded match data.
            </p>
            <Link
              href={featured ? `/matches/${featured.id}` : '/matches'}
              className="mt-4 inline-flex items-center gap-1.5 text-xs font-medium text-pitch hover:underline"
            >
              Ask inside match centre
              <ArrowRight className="h-3.5 w-3.5" strokeWidth={1.75} />
            </Link>
          </div>

          <div className="rounded-lg border border-border-subtle bg-surface p-6">
            <div className="flex items-center gap-2 text-pitch">
              <MessageSquare className="h-4 w-4" strokeWidth={1.75} />
              <h2 className="text-base font-semibold text-text-primary">Fan Zone</h2>
            </div>
            <p className="mt-2 text-sm leading-relaxed text-text-secondary">
              Join live AI-moderated match chat with fellow supporters in real time over WebSockets.
            </p>
            <Link
              href="/fan-zone"
              className="mt-4 inline-flex items-center gap-1.5 text-xs font-medium text-pitch hover:underline"
            >
              Enter Fan Zone
              <ArrowRight className="h-3.5 w-3.5" strokeWidth={1.75} />
            </Link>
          </div>
        </div>
      </section>
    </div>
  );
}
