'use client';

import { useQuery } from '@tanstack/react-query';
import { motion } from 'framer-motion';
import { AlertCircle, ChevronLeft, ChevronRight, Layers, Loader2 } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { cn } from '@/lib/cn';
import { fetchMyPredictions } from '@/services/predictions';
import { useAuthStore } from '@/store/auth.store';

const PAGE_SIZE = 15;

export function PredictionsHistoryView() {
  const { status: authStatus } = useAuthStore();
  const [page, setPage] = useState(0);

  const { data, isPending, isError, error } = useQuery({
    queryKey: ['my-predictions', 'demo', page, authStatus],
    queryFn: () => fetchMyPredictions('demo', { limit: PAGE_SIZE, offset: page * PAGE_SIZE }),
    enabled: authStatus === 'authenticated',
    staleTime: 10_000,
  });

  if (authStatus === 'idle' || authStatus === 'loading') {
    return (
      <div className="mx-auto flex max-w-5xl items-center justify-center px-4 py-20 text-sm text-text-secondary">
        <Loader2 className="mr-2 h-4 w-4 animate-spin text-pitch" strokeWidth={2} />
        Loading session...
      </div>
    );
  }

  if (authStatus !== 'authenticated') {
    return (
      <div className="mx-auto max-w-lg px-4 py-16">
        <div className="rounded-lg border border-border-subtle bg-surface p-8 text-center">
          <Layers className="mx-auto h-10 w-10 text-text-muted" strokeWidth={1.5} />
          <h1 className="mt-4 text-xl font-semibold text-text-primary">Sign in to view history</h1>
          <p className="mt-2 text-sm text-text-secondary">
            Your submitted predictions, lock statuses, and earned points appear here once you sign
            in.
          </p>
          <div className="mt-6 flex items-center justify-center gap-3">
            <Link
              href="/login"
              className="rounded-md bg-pitch px-4 py-2 text-sm font-medium text-canvas hover:opacity-90"
            >
              Sign in
            </Link>
            <Link
              href="/matches/demo"
              className="rounded-md border border-border-strong px-4 py-2 text-sm text-text-primary hover:bg-surface-elevated"
            >
              Watch demo match
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const predictions = data?.predictions ?? [];
  const total = data?.total ?? 0;
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  return (
    <motion.section
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.25 }}
      className="mx-auto w-full max-w-6xl px-4 py-10 sm:px-6 lg:px-8"
    >
      <div className="mb-8 flex flex-wrap items-end justify-between gap-4 border-b border-border-subtle pb-6">
        <div>
          <p className="font-mono text-xs uppercase tracking-wider text-pitch">Engagement</p>
          <h1 className="mt-1.5 text-3xl font-semibold tracking-tight text-text-primary">
            Prediction History
          </h1>
          <p className="mt-1 text-sm text-text-secondary">
            Your over-by-over run predictions and official backend-scored points.
          </p>
        </div>
        <Link
          href="/matches/demo"
          className="rounded-md bg-pitch px-4 py-2 text-sm font-medium text-canvas hover:opacity-90"
        >
          Predict live over
        </Link>
      </div>

      {isPending ? (
        <div className="flex items-center justify-center py-16 text-sm text-text-secondary">
          <Loader2 className="mr-2 h-4 w-4 animate-spin text-pitch" strokeWidth={2} />
          Loading predictions...
        </div>
      ) : isError ? (
        <div className="rounded-lg border border-red-500/40 bg-red-950/30 p-6 text-sm text-red-200">
          <div className="flex items-center gap-2 font-medium">
            <AlertCircle className="h-4 w-4" strokeWidth={1.75} />
            Unable to load predictions
          </div>
          <p className="mt-1.5 text-red-200/80">
            {error instanceof Error ? error.message : 'Request failed.'}
          </p>
        </div>
      ) : predictions.length === 0 ? (
        <div className="rounded-lg border border-border-subtle bg-surface p-10 text-center">
          <p className="text-sm text-text-secondary">
            You haven&apos;t submitted any predictions yet.
          </p>
          <Link
            href="/matches/demo"
            className="mt-4 inline-flex rounded-md border border-pitch/50 bg-pitch-soft/30 px-4 py-2 text-xs font-medium text-pitch hover:bg-pitch-soft/50"
          >
            Go to Demo Match
          </Link>
        </div>
      ) : (
        <div className="overflow-x-auto rounded-lg border border-border-subtle bg-surface">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-border-subtle font-mono text-[11px] uppercase text-text-muted">
                <th className="px-5 py-3">Match</th>
                <th className="px-3 py-3">Cycle</th>
                <th className="px-3 py-3">Inn / Over</th>
                <th className="px-3 py-3">Pick</th>
                <th className="px-3 py-3">Actual</th>
                <th className="px-3 py-3 text-right">Points</th>
                <th className="px-5 py-3 text-right">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border-subtle/70">
              {predictions.map((pred) => (
                <tr key={pred.id}>
                  <td className="px-5 py-3 font-mono text-xs text-text-primary">{pred.matchId}</td>
                  <td className="px-3 py-3 font-mono text-xs text-text-secondary">
                    #{pred.cycleNumber}
                  </td>
                  <td className="px-3 py-3 font-mono text-xs text-text-secondary">
                    Inn {pred.innings} &middot; Ov {pred.over}
                  </td>
                  <td className="px-3 py-3 font-mono text-xs font-medium text-text-primary">
                    {pred.bucket}
                  </td>
                  <td className="px-3 py-3 font-mono text-xs text-text-secondary">
                    {pred.actualRuns !== null && pred.actualBucket
                      ? `${pred.actualRuns} (${pred.actualBucket})`
                      : '—'}
                  </td>
                  <td className="px-3 py-3 text-right font-mono text-xs font-semibold tabular-nums">
                    <span
                      className={cn(
                        pred.points === 10
                          ? 'text-pitch'
                          : pred.points === 3
                            ? 'text-amber-300'
                            : 'text-text-muted',
                      )}
                    >
                      {pred.status === 'SCORED' ? `+${pred.points}` : '—'}
                    </span>
                  </td>
                  <td className="px-5 py-3 text-right font-mono text-[11px] text-text-secondary">
                    {pred.status}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>

          {totalPages > 1 ? (
            <div className="flex items-center justify-between border-t border-border-subtle px-5 py-3 text-xs text-text-secondary">
              <span className="font-mono">
                Page {page + 1} of {totalPages} ({total} total)
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={page === 0}
                  onClick={() => setPage((p) => Math.max(0, p - 1))}
                  className="inline-flex items-center gap-1 rounded-md border border-border-subtle px-2.5 py-1 disabled:opacity-40"
                >
                  <ChevronLeft className="h-3.5 w-3.5" strokeWidth={1.75} />
                  Prev
                </button>
                <button
                  type="button"
                  disabled={page + 1 >= totalPages}
                  onClick={() => setPage((p) => p + 1)}
                  className="inline-flex items-center gap-1 rounded-md border border-border-subtle px-2.5 py-1 disabled:opacity-40"
                >
                  Next
                  <ChevronRight className="h-3.5 w-3.5" strokeWidth={1.75} />
                </button>
              </div>
            </div>
          ) : null}
        </div>
      )}
    </motion.section>
  );
}
