'use client';

import type {
  BallHistoryItem,
  ChatMessageDto,
  CommentaryStatus,
  InningsScorecard,
  WsCommentaryGeneratedEvent,
} from '@krikbuzz/shared';
import { motion } from 'framer-motion';
import { AlertCircle, ArrowLeft, Radio, RefreshCw, Sparkles, WifiOff } from 'lucide-react';
import Link from 'next/link';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Skeleton } from '@/components/ui/skeleton';
import { TeamCrest } from '@/components/ui/team-crest';
import { useMatchSocket } from '@/hooks/useMatchSocket';
import { cn } from '@/lib/cn';
import type { MatchConnectionStatus } from '@/lib/match-socket-state';
import { fetchMatchCommentary } from '@/services/ai';
import { AdminSimulatorControls } from './admin-simulator-controls';
import { AskMatchPanel } from './ask-match-panel';
import { MatchChatPanel } from './match-chat-panel';
import { PredictionCard } from './prediction-card';

function connectionBadge(status: MatchConnectionStatus): {
  label: string;
  className: string;
  pulse: boolean;
} {
  switch (status) {
    case 'LIVE':
      return {
        label: 'LIVE',
        className: 'border-pitch/50 bg-pitch-soft/60 text-pitch',
        pulse: true,
      };
    case 'RECONNECTING':
      return {
        label: 'RECONNECTING',
        className: 'border-amber-500/50 bg-amber-950/50 text-amber-300',
        pulse: true,
      };
    case 'CONNECTING':
      return {
        label: 'CONNECTING',
        className: 'border-border-strong bg-surface-elevated text-text-secondary',
        pulse: false,
      };
    case 'OFFLINE':
      return {
        label: 'OFFLINE',
        className: 'border-red-500/40 bg-red-950/40 text-red-300',
        pulse: false,
      };
  }
}

export function formatDeliveryChip(ball: BallHistoryItem): { label: string; className: string } {
  if (ball.isWicket) {
    return { label: 'W', className: 'border-red-500/60 bg-red-950/70 text-red-200 font-semibold' };
  }
  if (ball.extraType === 'WIDE') {
    return {
      label: ball.extraRuns > 1 ? `${ball.extraRuns}Wd` : 'Wd',
      className: 'border-amber-500/40 bg-amber-950/50 text-amber-200',
    };
  }
  if (ball.extraType === 'NO_BALL') {
    return {
      label: ball.batRuns > 0 ? `${ball.batRuns}Nb` : 'Nb',
      className: 'border-amber-500/40 bg-amber-950/50 text-amber-200',
    };
  }
  if (ball.extraType === 'BYE') {
    return {
      label: `${ball.extraRuns}B`,
      className: 'border-border-strong bg-surface-elevated text-text-secondary',
    };
  }
  if (ball.extraType === 'LEG_BYE') {
    return {
      label: `${ball.extraRuns}LB`,
      className: 'border-border-strong bg-surface-elevated text-text-secondary',
    };
  }
  if (ball.batRuns === 6) {
    return { label: '6', className: 'border-pitch/70 bg-pitch/20 text-pitch font-semibold' };
  }
  if (ball.batRuns === 4) {
    return { label: '4', className: 'border-sky-500/50 bg-sky-950/60 text-sky-200 font-semibold' };
  }
  if (ball.batRuns === 0) {
    return { label: '0', className: 'border-border-subtle bg-canvas text-text-muted' };
  }
  return {
    label: String(ball.batRuns),
    className: 'border-border-subtle bg-surface-elevated text-text-primary',
  };
}

function ScorecardSkeleton() {
  return (
    <div className="mx-auto w-full max-w-7xl space-y-6 px-4 py-8 sm:px-6 lg:px-8">
      <Skeleton className="h-4 w-24" />
      <div className="rounded-lg border border-border-subtle bg-surface p-6">
        <Skeleton className="h-5 w-40" />
        <Skeleton className="mt-3 h-8 w-2/3" />
        <Skeleton className="mt-6 h-14 w-48" />
        <Skeleton className="mt-6 h-10 w-full" />
      </div>
      <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
        <Skeleton className="h-80 lg:col-span-8" />
        <Skeleton className="h-80 lg:col-span-4" />
      </div>
    </div>
  );
}

function ScorecardTabs({ scorecard }: { scorecard: InningsScorecard }) {
  const [tab, setTab] = useState<'batting' | 'bowling'>('batting');

  return (
    <div className="overflow-hidden rounded-lg border border-border-subtle bg-surface">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border-subtle px-5 py-3">
        <div
          className="inline-flex rounded-md border border-border-subtle bg-canvas p-0.5"
          role="tablist"
          aria-label="Scorecard view"
        >
          <button
            type="button"
            role="tab"
            id="tab-batting"
            aria-selected={tab === 'batting'}
            aria-controls="panel-batting"
            onClick={() => setTab('batting')}
            className={cn(
              'rounded px-3 py-1.5 text-xs font-medium transition-colors',
              tab === 'batting'
                ? 'bg-surface-elevated text-pitch'
                : 'text-text-secondary hover:text-text-primary',
            )}
          >
            Batting
          </button>
          <button
            type="button"
            role="tab"
            id="tab-bowling"
            aria-selected={tab === 'bowling'}
            aria-controls="panel-bowling"
            onClick={() => setTab('bowling')}
            className={cn(
              'rounded px-3 py-1.5 text-xs font-medium transition-colors',
              tab === 'bowling'
                ? 'bg-surface-elevated text-pitch'
                : 'text-text-secondary hover:text-text-primary',
            )}
          >
            Bowling
          </button>
        </div>

        <span className="font-mono text-xs tabular-nums text-text-secondary">
          {scorecard.battingTeam.shortName} {scorecard.totalRuns}/{scorecard.totalWickets} (
          {scorecard.overs} ov)
        </span>
      </div>

      {tab === 'batting' ? (
        <div id="panel-batting" role="tabpanel" aria-labelledby="tab-batting">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[440px] text-left text-sm">
              <thead>
                <tr className="border-b border-border-subtle font-mono text-[11px] uppercase text-text-muted">
                  <th className="px-5 py-2.5">Batter</th>
                  <th className="px-3 py-2.5 text-right">R</th>
                  <th className="px-3 py-2.5 text-right">B</th>
                  <th className="px-3 py-2.5 text-right">4s</th>
                  <th className="px-3 py-2.5 text-right">6s</th>
                  <th className="px-5 py-2.5 text-right">SR</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border-subtle/70">
                {scorecard.batters.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-5 py-8 text-center text-text-muted">
                      Waiting for opening batters.
                    </td>
                  </tr>
                ) : (
                  scorecard.batters.map((batter) => (
                    <tr
                      key={batter.playerId}
                      className={batter.isOnStrike ? 'bg-pitch-soft/15' : undefined}
                    >
                      <td className="px-5 py-3">
                        <p className="font-medium text-text-primary">
                          {batter.name}
                          {batter.isOnStrike ? (
                            <span className="ml-1 text-pitch" aria-label="on strike">
                              *
                            </span>
                          ) : null}
                        </p>
                        <p className="text-xs text-text-muted">
                          {batter.dismissalText ?? (batter.isAtCrease ? 'not out' : 'yet to bat')}
                        </p>
                      </td>
                      <td className="px-3 py-3 text-right font-mono font-medium tabular-nums text-text-primary">
                        {batter.runs}
                      </td>
                      <td className="px-3 py-3 text-right font-mono tabular-nums text-text-secondary">
                        {batter.balls}
                      </td>
                      <td className="px-3 py-3 text-right font-mono tabular-nums text-text-secondary">
                        {batter.fours}
                      </td>
                      <td className="px-3 py-3 text-right font-mono tabular-nums text-text-secondary">
                        {batter.sixes}
                      </td>
                      <td className="px-5 py-3 text-right font-mono tabular-nums text-text-secondary">
                        {batter.strikeRate.toFixed(1)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border-subtle bg-canvas/50 px-5 py-3 font-mono text-xs text-text-secondary">
            <span>
              Extras: <strong className="text-text-primary">{scorecard.extras.total}</strong> (w{' '}
              {scorecard.extras.wides}, nb {scorecard.extras.noBalls}, b {scorecard.extras.byes}, lb{' '}
              {scorecard.extras.legByes}
              {scorecard.extras.penalties > 0 ? `, p ${scorecard.extras.penalties}` : ''})
            </span>
            <span className="tabular-nums">CRR: {scorecard.currentRunRate.toFixed(2)}</span>
          </div>
        </div>
      ) : (
        <div id="panel-bowling" role="tabpanel" aria-labelledby="tab-bowling">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[440px] text-left text-sm">
              <thead>
                <tr className="border-b border-border-subtle font-mono text-[11px] uppercase text-text-muted">
                  <th className="px-5 py-2.5">Bowler</th>
                  <th className="px-3 py-2.5 text-right">O</th>
                  <th className="px-3 py-2.5 text-right">M</th>
                  <th className="px-3 py-2.5 text-right">R</th>
                  <th className="px-3 py-2.5 text-right">W</th>
                  <th className="px-5 py-2.5 text-right">Econ</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border-subtle/70">
                {scorecard.bowlers.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-5 py-8 text-center text-text-muted">
                      No overs bowled yet.
                    </td>
                  </tr>
                ) : (
                  scorecard.bowlers.map((bowler) => (
                    <tr
                      key={bowler.playerId}
                      className={bowler.isCurrentBowler ? 'bg-pitch-soft/15' : undefined}
                    >
                      <td className="px-5 py-3 font-medium text-text-primary">
                        {bowler.name}
                        {bowler.isCurrentBowler ? (
                          <span className="ml-2 font-mono text-[10px] uppercase text-pitch">
                            bowling
                          </span>
                        ) : null}
                      </td>
                      <td className="px-3 py-3 text-right font-mono tabular-nums text-text-secondary">
                        {bowler.overs}
                      </td>
                      <td className="px-3 py-3 text-right font-mono tabular-nums text-text-secondary">
                        {bowler.maidens}
                      </td>
                      <td className="px-3 py-3 text-right font-mono tabular-nums text-text-secondary">
                        {bowler.runsConceded}
                      </td>
                      <td className="px-3 py-3 text-right font-mono font-medium tabular-nums text-text-primary">
                        {bowler.wickets}
                      </td>
                      <td className="px-5 py-3 text-right font-mono tabular-nums text-text-secondary">
                        {bowler.economy.toFixed(2)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}

export function MatchScoreboard({ matchId }: { matchId: string }) {
  const [selectedInnings, setSelectedInnings] = useState<number | null>(null);
  const [incomingChat, setIncomingChat] = useState<ChatMessageDto | null>(null);
  const [deletedChatId, setDeletedChatId] = useState<string | null>(null);
  const [aiCommentaries, setAiCommentaries] = useState<
    Record<string, { id: string; content: string | null; status: CommentaryStatus }>
  >({});

  const handleChatMessage = useCallback((msg: ChatMessageDto) => {
    setIncomingChat(msg);
  }, []);
  const handleChatDeleted = useCallback((id: string) => {
    setDeletedChatId(id);
  }, []);
  const handleCommentaryGenerated = useCallback((event: WsCommentaryGeneratedEvent) => {
    setAiCommentaries((prev) => {
      const existing = prev[event.ballId];
      if (existing && existing.id === event.commentary.id && existing.status === 'GENERATED') {
        return prev;
      }
      const next = {
        ...prev,
        [event.ballId]: {
          id: event.commentary.id,
          content: event.commentary.content,
          status: 'GENERATED' as CommentaryStatus,
        },
      };
      // Bound client memory during long-running live matches.
      const keys = Object.keys(next);
      if (keys.length > 150) {
        const trimmed: typeof next = {};
        for (const k of keys.slice(-150)) {
          trimmed[k] = next[k]!;
        }
        return trimmed;
      }
      return next;
    });
  }, []);

  const {
    match: data,
    status: socketStatus,
    lastSeq,
    isLoading,
    error,
    reconnect,
  } = useMatchSocket(matchId, {
    onChatMessage: handleChatMessage,
    onChatDeleted: handleChatDeleted,
    onCommentaryGenerated: handleCommentaryGenerated,
  });

  const activeCycleId = data?.currentCycle?.id;

  // Reset AI commentary map when switching match or rotating cycle.
  useEffect(() => {
    setAiCommentaries({});
  }, [matchId, activeCycleId]);

  // Hydrate persisted AI commentary history on mount, cycle change, or WS reconnect.
  useEffect(() => {
    if (!activeCycleId || (socketStatus !== 'LIVE' && socketStatus !== 'CONNECTING')) {
      return;
    }
    let cancelled = false;
    void fetchMatchCommentary(matchId, { cycleId: activeCycleId, limit: 100 })
      .then((res) => {
        if (cancelled) return;
        setAiCommentaries((prev) => {
          const next = { ...prev };
          for (const item of res.commentaries) {
            next[item.ballId] = {
              id: item.id,
              content: item.content,
              status: item.status,
            };
          }
          return next;
        });
      })
      .catch(() => {
        // Non-blocking: scoreboard and deterministic delivery lines keep working.
      });
    return () => {
      cancelled = true;
    };
  }, [matchId, activeCycleId, socketStatus]);

  const currentOverInfo = useMemo(() => {
    if (!data || data.recentBalls.length === 0) return null;
    const latest = data.recentBalls[data.recentBalls.length - 1]!;
    const balls = data.recentBalls.filter(
      (b) => b.inningsNumber === latest.inningsNumber && b.overNumber === latest.overNumber,
    );
    const totalRuns = balls.reduce((sum, b) => sum + b.totalRuns, 0);
    const legalCount = balls.filter((b) => b.isLegal).length;
    return {
      inningsNumber: latest.inningsNumber,
      overLabel: latest.overNumber + 1,
      balls,
      totalRuns,
      legalCount,
    };
  }, [data]);

  const latestKeyEvent = useMemo(() => {
    const latest = data?.recentBalls[data.recentBalls.length - 1];
    if (!latest) return '';
    if (latest.isWicket) return `Wicket! ${latest.batter.name} out. Seq ${latest.seq}.`;
    if (latest.batRuns === 6) return `Six runs! ${latest.batter.name}. Seq ${latest.seq}.`;
    if (latest.batRuns === 4) return `Four runs! ${latest.batter.name}. Seq ${latest.seq}.`;
    return '';
  }, [data]);

  if (isLoading) {
    return <ScorecardSkeleton />;
  }

  if (error || !data) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-16">
        <Link
          href="/matches"
          className="mb-6 inline-flex items-center gap-1.5 text-sm text-text-secondary hover:text-text-primary"
        >
          <ArrowLeft className="h-4 w-4" strokeWidth={1.75} />
          Back to matches
        </Link>
        <div className="rounded-lg border border-red-500/40 bg-red-950/30 p-6 text-sm text-red-200">
          <div className="flex items-center gap-2 font-medium">
            <AlertCircle className="h-4 w-4" strokeWidth={1.75} />
            Match could not be loaded
          </div>
          <p className="mt-2 text-red-200/80">{error ?? 'Unable to reach match API.'}</p>
          <button
            type="button"
            onClick={reconnect}
            className="mt-4 inline-flex items-center gap-1.5 rounded-md border border-red-400/40 px-3 py-1.5 text-xs font-medium hover:bg-red-900/30"
          >
            <RefreshCw className="h-3.5 w-3.5" strokeWidth={1.75} />
            Retry
          </button>
        </div>
      </div>
    );
  }

  const badge = connectionBadge(socketStatus);
  const activeScorecard =
    data.inningsScorecards.find((inn) => inn.inningsNumber === selectedInnings) ??
    data.currentScorecard;
  const recentReversed = [...data.recentBalls].reverse();

  return (
    <motion.section
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.25, ease: [0.22, 1, 0.36, 1] }}
      className="mx-auto w-full max-w-7xl px-4 py-6 sm:px-6 sm:py-8 lg:px-8"
    >
      {/* Screen-reader live alert for wickets & boundaries */}
      <div className="sr-only" aria-live="polite" aria-atomic="true">
        {latestKeyEvent}
      </div>

      <Link
        href="/matches"
        className="mb-5 inline-flex items-center gap-1.5 text-sm text-text-secondary transition-colors hover:text-text-primary"
      >
        <ArrowLeft className="h-4 w-4" strokeWidth={1.75} />
        All matches
      </Link>

      {/* Hero Scoreboard Header */}
      <div className="rounded-lg border border-border-subtle bg-surface p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-border-subtle pb-4">
          <div className="flex items-start gap-3">
            <div className="hidden items-center -space-x-1.5 sm:flex">
              <TeamCrest shortName={data.teamA.shortName} size="md" accent />
              <TeamCrest shortName={data.teamB.shortName} size="md" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <span
                  className={cn(
                    'inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 font-mono text-[11px] font-medium',
                    data.status === 'LIVE'
                      ? 'border-pitch/50 bg-pitch-soft/60 text-pitch'
                      : data.status === 'INNINGS_BREAK'
                        ? 'border-amber-500/40 bg-amber-950/40 text-amber-300'
                        : 'border-border-strong bg-surface-elevated text-text-secondary',
                  )}
                >
                  {data.status}
                </span>
                <span className="font-mono text-xs text-text-muted">
                  {data.matchType} &middot; {data.maxOvers} ov &middot; Cycle #
                  {data.activeCycleNumber} &middot; Seq #{lastSeq}
                </span>
              </div>
              <h1 className="mt-2 text-xl font-semibold tracking-tight text-text-primary sm:text-3xl">
                {data.teamA.name} vs {data.teamB.name}
              </h1>
              <p className="mt-0.5 text-xs text-text-secondary sm:text-sm">{data.venue}</p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <span
              className={cn(
                'inline-flex items-center gap-2 rounded-md border px-3 py-1.5 font-mono text-xs font-medium',
                badge.className,
              )}
              aria-live="polite"
            >
              {socketStatus === 'OFFLINE' ? (
                <WifiOff className="h-3.5 w-3.5" strokeWidth={1.75} />
              ) : (
                <Radio className="h-3.5 w-3.5" strokeWidth={1.75} />
              )}
              {badge.pulse ? (
                <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-current" />
              ) : null}
              {badge.label}
            </span>
            {socketStatus === 'OFFLINE' ? (
              <button
                type="button"
                onClick={reconnect}
                className="inline-flex items-center gap-1 rounded-md border border-border-strong bg-surface-elevated px-2.5 py-1.5 text-xs text-text-primary hover:bg-canvas"
              >
                <RefreshCw className="h-3 w-3" strokeWidth={1.75} />
                Reconnect
              </button>
            ) : null}
          </div>
        </div>

        {/* Live Score & Match Context */}
        <div className="mt-5 grid grid-cols-1 gap-4 lg:grid-cols-12">
          <div className="lg:col-span-7">
            {data.currentScorecard ? (
              <div>
                <p className="font-mono text-xs uppercase tracking-wider text-text-muted">
                  Innings {data.currentScorecard.inningsNumber} &middot;{' '}
                  {data.currentScorecard.battingTeam.name}
                </p>
                <div className="mt-1 flex flex-wrap items-baseline gap-x-4 gap-y-1">
                  <motion.span
                    key={`${data.currentScorecard.totalRuns}-${data.currentScorecard.totalWickets}`}
                    initial={{ opacity: 0.75, y: 2 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.16 }}
                    className="font-mono text-4xl font-semibold tabular-nums text-text-primary sm:text-5xl"
                  >
                    {data.currentScorecard.totalRuns}/{data.currentScorecard.totalWickets}
                  </motion.span>
                  <span className="font-mono text-lg tabular-nums text-text-secondary">
                    ({data.currentScorecard.overs} ov)
                  </span>
                  <span className="font-mono text-sm tabular-nums text-pitch">
                    CRR {data.currentScorecard.currentRunRate.toFixed(2)}
                  </span>
                </div>

                {data.target !== null && data.currentScorecard.remainingRuns !== null ? (
                  <p className="mt-2 font-mono text-xs text-text-secondary">
                    Target <strong className="text-text-primary">{data.target}</strong> &middot;
                    Need{' '}
                    <strong className="text-pitch">{data.currentScorecard.remainingRuns}</strong>{' '}
                    from{' '}
                    <strong className="text-text-primary">
                      {data.currentScorecard.remainingLegalBalls}
                    </strong>{' '}
                    balls
                    {data.currentScorecard.requiredRunRate !== null
                      ? ` · RRR ${data.currentScorecard.requiredRunRate.toFixed(2)}`
                      : ''}
                  </p>
                ) : null}

                {data.resultSummary ? (
                  <p className="mt-3 text-sm font-semibold text-pitch">{data.resultSummary}</p>
                ) : data.status === 'INNINGS_BREAK' ? (
                  <p className="mt-3 text-sm font-medium text-amber-300">
                    Innings break &mdash; second innings will begin shortly.
                  </p>
                ) : null}
              </div>
            ) : (
              <p className="text-sm text-text-muted">Waiting for match to start.</p>
            )}
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:col-span-5">
            <div className="rounded-md border border-border-subtle bg-canvas p-3.5">
              <p className="font-mono text-[11px] uppercase text-text-muted">At Crease</p>
              {data.currentBatter ? (
                <div className="mt-2 space-y-1.5 text-sm">
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate font-medium text-text-primary">
                      {data.currentBatter.name} <span className="text-pitch">*</span>
                    </span>
                    <span className="font-mono text-xs tabular-nums text-text-secondary">
                      {data.currentBatter.runs} ({data.currentBatter.balls})
                    </span>
                  </div>
                  {data.nonStriker ? (
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate text-text-secondary">{data.nonStriker.name}</span>
                      <span className="font-mono text-xs tabular-nums text-text-muted">
                        {data.nonStriker.runs} ({data.nonStriker.balls})
                      </span>
                    </div>
                  ) : null}
                </div>
              ) : (
                <p className="mt-2 text-xs text-text-muted">&mdash;</p>
              )}
            </div>

            <div className="rounded-md border border-border-subtle bg-canvas p-3.5">
              <p className="font-mono text-[11px] uppercase text-text-muted">Bowling</p>
              {data.currentBowler ? (
                <div className="mt-2 text-sm">
                  <p className="truncate font-medium text-text-primary">
                    {data.currentBowler.name}
                  </p>
                  <p className="mt-1 font-mono text-xs tabular-nums text-text-secondary">
                    {data.currentBowler.wickets}-{data.currentBowler.runsConceded} (
                    {data.currentBowler.overs} ov &middot; Econ{' '}
                    {data.currentBowler.economy.toFixed(2)})
                  </p>
                </div>
              ) : (
                <p className="mt-2 text-xs text-text-muted">&mdash;</p>
              )}
            </div>
          </div>
        </div>

        {/* Current Over Visualization */}
        <div className="mt-5 border-t border-border-subtle pt-4">
          <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
            <p className="font-mono text-[11px] uppercase tracking-wider text-text-muted">
              {currentOverInfo
                ? `Current Over · Inn ${currentOverInfo.inningsNumber} Over ${currentOverInfo.overLabel}`
                : 'Current Over'}
            </p>
            {currentOverInfo ? (
              <span className="font-mono text-xs tabular-nums text-text-secondary">
                {currentOverInfo.totalRuns} run{currentOverInfo.totalRuns === 1 ? '' : 's'} &middot;{' '}
                {currentOverInfo.legalCount}/6 legal balls
              </span>
            ) : null}
          </div>

          {!currentOverInfo || currentOverInfo.balls.length === 0 ? (
            <p className="text-xs text-text-muted">No balls bowled in this cycle yet.</p>
          ) : (
            <div className="flex flex-wrap gap-2">
              {currentOverInfo.balls.map((ball) => {
                const chip = formatDeliveryChip(ball);
                return (
                  <span
                    key={ball.id}
                    aria-label={`Ball ${ball.overNumber}.${ball.ballNumber}: ${chip.label}`}
                    title={`#${ball.seq} (${ball.overNumber}.${ball.ballNumber}) ${ball.commentary ?? ''}`}
                    className={cn(
                      'inline-flex h-9 min-w-[2.25rem] items-center justify-center rounded-md border px-2 font-mono text-xs tabular-nums',
                      chip.className,
                    )}
                  >
                    {chip.label}
                  </span>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Main Content Grid */}
      <div className="mt-6 grid grid-cols-1 gap-6 lg:mt-8 lg:grid-cols-12 lg:gap-8">
        <div className="space-y-4 lg:col-span-8">
          <AdminSimulatorControls
            matchId={matchId}
            simulatorRunning={data.simulatorRunning}
            onActionComplete={reconnect}
          />

          {data.inningsScorecards.length > 1 ? (
            <div className="flex flex-wrap items-center gap-2">
              {data.inningsScorecards.map((inn) => (
                <button
                  key={inn.inningsId}
                  type="button"
                  onClick={() => setSelectedInnings(inn.inningsNumber)}
                  className={cn(
                    'rounded-md border px-3 py-1.5 font-mono text-xs transition-colors',
                    activeScorecard?.inningsNumber === inn.inningsNumber
                      ? 'border-pitch/50 bg-pitch-soft/50 text-pitch'
                      : 'border-border-subtle bg-surface text-text-secondary hover:text-text-primary',
                  )}
                >
                  Inn {inn.inningsNumber}: {inn.battingTeam.shortName} {inn.totalRuns}/
                  {inn.totalWickets}
                </button>
              ))}
            </div>
          ) : null}

          {activeScorecard ? <ScorecardTabs scorecard={activeScorecard} /> : null}

          {/* Ball-by-ball Timeline */}
          <div className="rounded-lg border border-border-subtle bg-surface">
            <div className="flex items-center justify-between border-b border-border-subtle px-5 py-3.5">
              <h2 className="text-sm font-semibold text-text-primary">Ball-by-ball timeline</h2>
              <span className="font-mono text-xs text-text-muted">Latest first</span>
            </div>

            {recentReversed.length === 0 ? (
              <p className="px-5 py-8 text-center text-sm text-text-muted">
                Deliveries will appear here as soon as the match begins.
              </p>
            ) : (
              <ul className="divide-y divide-border-subtle/70">
                {recentReversed.map((ball) => {
                  const chip = formatDeliveryChip(ball);
                  const aiEntry = aiCommentaries[ball.id];
                  return (
                    <li key={ball.id} className="flex items-start gap-3 px-5 py-3.5">
                      <span
                        className={cn(
                          'mt-0.5 inline-flex h-7 min-w-[2.2rem] shrink-0 items-center justify-center rounded-md border px-1.5 font-mono text-[11px] tabular-nums',
                          chip.className,
                        )}
                      >
                        {chip.label}
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2 font-mono text-[11px] text-text-muted">
                          <span>
                            Inn {ball.inningsNumber} &middot; {ball.overNumber}.{ball.ballNumber}
                          </span>
                          <span>#{ball.seq}</span>
                        </div>
                        <p className="mt-1 text-xs leading-relaxed text-text-secondary">
                          {ball.commentary ??
                            `${ball.bowler.name} to ${ball.batter.name}, ${ball.totalRuns} run${ball.totalRuns === 1 ? '' : 's'}.`}
                        </p>
                        {aiEntry?.status === 'GENERATED' && aiEntry.content ? (
                          <p className="mt-1.5 flex items-start gap-1.5 rounded border border-pitch/25 bg-pitch-soft/15 px-2.5 py-1.5 text-[11px] leading-relaxed text-text-primary">
                            <Sparkles
                              className="mt-0.5 h-3 w-3 shrink-0 text-pitch"
                              strokeWidth={1.75}
                            />
                            <span>{aiEntry.content}</span>
                          </p>
                        ) : aiEntry?.status === 'PENDING' ? (
                          <p className="mt-1 font-mono text-[10px] text-text-muted">
                            Generating commentary...
                          </p>
                        ) : aiEntry?.status === 'FAILED' ? (
                          <p className="mt-1 font-mono text-[10px] text-text-muted">
                            Commentary unavailable
                          </p>
                        ) : null}
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </div>

        {/* Right Rail: Predictions, Ask the Match, Live Chat */}
        <aside className="space-y-6 lg:col-span-4">
          <PredictionCard matchId={matchId} />

          <AskMatchPanel matchId={matchId} cycleId={activeCycleId} />

          <MatchChatPanel
            matchId={matchId}
            incomingMessage={incomingChat}
            deletedMessageId={deletedChatId}
            isConnected={socketStatus === 'LIVE'}
          />
        </aside>
      </div>
    </motion.section>
  );
}
