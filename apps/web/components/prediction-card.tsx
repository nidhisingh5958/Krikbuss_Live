'use client';

import type { PredictionBucketLabel, PredictionDto } from '@krikbuzz/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AnimatePresence, motion } from 'framer-motion';
import { Check, Layers, Loader2, Lock } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { cn } from '@/lib/cn';
import { ApiClientError } from '@/services/api-client';
import { fetchPredictionStatus, submitPredictionApi } from '@/services/predictions';
import { useAuthStore } from '@/store/auth.store';

const BUCKETS: Array<{ value: PredictionBucketLabel; label: string; hint: string }> = [
  { value: '0-5', label: '0–5', hint: 'Low over' },
  { value: '6-10', label: '6–10', hint: 'Par over' },
  { value: '11+', label: '11+', hint: 'Big over' },
];

function formatBucketLabel(bucket: PredictionBucketLabel): string {
  return bucket === '0-5' ? '0–5' : bucket === '6-10' ? '6–10' : '11+';
}

function ScoredResultBanner({ prediction }: { prediction: PredictionDto }) {
  const outcomeLabel =
    prediction.outcome === 'EXACT'
      ? 'EXACT PREDICTION'
      : prediction.outcome === 'ADJACENT'
        ? 'ADJACENT PREDICTION'
        : 'MISSED';

  const toneClass =
    prediction.outcome === 'EXACT'
      ? 'border-pitch/50 bg-pitch-soft/35 text-emerald-100'
      : prediction.outcome === 'ADJACENT'
        ? 'border-amber-500/40 bg-amber-950/35 text-amber-100'
        : 'border-border-strong bg-canvas text-text-secondary';

  return (
    <motion.div
      key={prediction.id}
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -6 }}
      transition={{ duration: 0.22 }}
      className={cn('rounded-md border p-3.5', toneClass)}
    >
      <div className="flex items-center justify-between gap-2">
        <span className="font-mono text-[10px] uppercase tracking-wider text-text-muted">
          Over {prediction.over} Result (Inn {prediction.innings})
        </span>
        <span className="font-mono text-xs font-semibold tabular-nums">
          +{prediction.points} PTS
        </span>
      </div>
      <div className="mt-2 flex items-center justify-between text-xs">
        <span>
          Predicted: <strong>{formatBucketLabel(prediction.bucket)}</strong>
        </span>
        <span>
          Actual: <strong>{prediction.actualRuns ?? 0} runs</strong> (
          {prediction.actualBucket ? formatBucketLabel(prediction.actualBucket) : '—'})
        </span>
      </div>
      <p className="mt-1.5 font-mono text-[11px] font-semibold tracking-wide">{outcomeLabel}</p>
    </motion.div>
  );
}

export function PredictionCard({ matchId }: { matchId: string }) {
  const queryClient = useQueryClient();
  const { status: authStatus } = useAuthStore();
  const [selectedBucket, setSelectedBucket] = useState<PredictionBucketLabel | null>(null);
  const [feedbackError, setFeedbackError] = useState<string | null>(null);

  const { data, isPending } = useQuery({
    queryKey: ['prediction-status', matchId, authStatus],
    queryFn: () => fetchPredictionStatus(matchId),
    staleTime: 5_000,
  });

  const submitMutation = useMutation({
    mutationFn: (bucket: PredictionBucketLabel) => {
      if (!data?.nextEligibleOver) {
        throw new Error('No upcoming over is currently open for predictions.');
      }
      return submitPredictionApi(matchId, {
        innings: data.currentInnings,
        over: data.nextEligibleOver,
        bucket,
      });
    },
    onSuccess: () => {
      setFeedbackError(null);
      setSelectedBucket(null);
      void queryClient.invalidateQueries({ queryKey: ['prediction-status', matchId] });
      void queryClient.invalidateQueries({ queryKey: ['my-predictions', matchId] });
    },
    onError: (err) => {
      setFeedbackError(
        err instanceof ApiClientError ? err.message : 'Unable to submit prediction.',
      );
      void queryClient.invalidateQueries({ queryKey: ['prediction-status', matchId] });
    },
  });

  const isAuthenticated = authStatus === 'authenticated';
  const canSubmit =
    Boolean(data?.isWindowOpen) &&
    Boolean(data?.nextEligibleOver) &&
    !data?.hasPredicted &&
    isAuthenticated &&
    selectedBucket !== null &&
    !submitMutation.isPending;

  return (
    <div className="rounded-lg border border-border-subtle bg-surface p-5">
      <div className="flex items-center justify-between gap-2 border-b border-border-subtle pb-3.5">
        <div className="flex items-center gap-2">
          <Layers className="h-4 w-4 text-pitch" strokeWidth={1.75} />
          <h2 className="text-sm font-semibold text-text-primary">Predict the next over</h2>
        </div>
        {data?.nextEligibleOver && data.isWindowOpen ? (
          <span className="rounded-md border border-pitch/40 bg-pitch-soft/50 px-2 py-0.5 font-mono text-[10px] font-medium text-pitch">
            Inn {data.currentInnings} &middot; Over {data.nextEligibleOver}
          </span>
        ) : (
          <span className="inline-flex items-center gap-1 rounded-md border border-border-strong bg-surface-elevated px-2 py-0.5 font-mono text-[10px] text-text-muted">
            <Lock className="h-2.5 w-2.5" strokeWidth={2} />
            LOCKED
          </span>
        )}
      </div>

      {isPending ? (
        <div className="flex items-center justify-center py-8 text-xs text-text-secondary">
          <Loader2 className="mr-2 h-4 w-4 animate-spin text-pitch" strokeWidth={2} />
          Checking prediction window...
        </div>
      ) : data ? (
        <div className="mt-4 space-y-4">
          {!data.isWindowOpen ? (
            <div className="rounded-md border border-border-subtle bg-canvas px-3.5 py-3 text-xs text-text-secondary">
              {data.reasonClosed ?? 'Prediction window is currently closed.'}
            </div>
          ) : data.hasPredicted && data.existingPrediction ? (
            <div className="rounded-md border border-pitch/40 bg-pitch-soft/25 px-3.5 py-3">
              <div className="flex items-center gap-1.5 text-xs font-medium text-pitch">
                <Check className="h-4 w-4" strokeWidth={2} />
                Prediction submitted for Over {data.existingPrediction.over}
              </div>
              <p className="mt-1 text-xs text-text-secondary">
                Your pick:{' '}
                <strong className="text-text-primary">
                  {formatBucketLabel(data.existingPrediction.bucket)} runs
                </strong>{' '}
                &middot; Status:{' '}
                <span className="font-mono text-[11px]">{data.existingPrediction.status}</span>
              </p>
            </div>
          ) : (
            <>
              <p className="text-xs text-text-secondary">
                How many total runs (including extras) will be scored in{' '}
                <strong className="text-text-primary">
                  Innings {data.currentInnings}, Over {data.nextEligibleOver}
                </strong>
                ?
              </p>

              <div className="grid grid-cols-3 gap-2">
                {BUCKETS.map((bucket) => {
                  const selected = selectedBucket === bucket.value;
                  return (
                    <button
                      key={bucket.value}
                      type="button"
                      disabled={!isAuthenticated || submitMutation.isPending}
                      onClick={() => {
                        setSelectedBucket(bucket.value);
                        setFeedbackError(null);
                      }}
                      className={cn(
                        'rounded-md border px-2 py-2.5 text-center transition-colors disabled:opacity-50',
                        selected
                          ? 'border-pitch bg-pitch/15 text-pitch'
                          : 'border-border-strong bg-canvas text-text-primary hover:border-text-muted',
                      )}
                    >
                      <span className="block font-mono text-sm font-semibold">{bucket.label}</span>
                      <span className="mt-0.5 block text-[10px] text-text-muted">
                        {bucket.hint}
                      </span>
                    </button>
                  );
                })}
              </div>

              {feedbackError ? (
                <p role="alert" className="text-xs text-red-300">
                  {feedbackError}
                </p>
              ) : null}

              {isAuthenticated ? (
                <button
                  type="button"
                  disabled={!canSubmit}
                  onClick={() => {
                    if (selectedBucket) submitMutation.mutate(selectedBucket);
                  }}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-md bg-pitch px-4 py-2 text-sm font-medium text-canvas transition-opacity hover:opacity-90 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {submitMutation.isPending ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" strokeWidth={2} />
                      Submitting...
                    </>
                  ) : (
                    'Submit Prediction'
                  )}
                </button>
              ) : (
                <Link
                  href="/login"
                  className="inline-flex w-full items-center justify-center rounded-md border border-pitch/40 bg-pitch-soft/30 px-4 py-2 text-xs font-medium text-pitch hover:bg-pitch-soft/50"
                >
                  Sign in to submit predictions
                </Link>
              )}

              <p className="text-center font-mono text-[10px] text-text-muted">
                Exact: +10 pts &middot; Adjacent: +3 pts &middot; Locks on ball 1
              </p>
            </>
          )}

          <AnimatePresence mode="wait">
            {data.latestScoredPrediction ? (
              <ScoredResultBanner prediction={data.latestScoredPrediction} />
            ) : null}
          </AnimatePresence>
        </div>
      ) : null}
    </div>
  );
}
