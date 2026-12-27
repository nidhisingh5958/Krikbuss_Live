'use client';

import type { SimulationAction } from '@krikbuzz/shared';
import { Loader2, Play, ShieldCheck, Square, StepForward } from 'lucide-react';
import { useState } from 'react';
import { ApiClientError } from '@/services/api-client';
import { controlMatchSimulation } from '@/services/matches';
import { useAuthStore } from '@/store/auth.store';

interface AdminSimulatorControlsProps {
  matchId: string;
  simulatorRunning: boolean;
  onActionComplete?: () => void;
}

export function AdminSimulatorControls({
  matchId,
  simulatorRunning,
  onActionComplete,
}: AdminSimulatorControlsProps) {
  const { user, status } = useAuthStore();
  const [confirmAction, setConfirmAction] = useState<SimulationAction | null>(null);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  if (status !== 'authenticated' || user?.role !== 'ADMIN') {
    return null;
  }

  const executeAction = async (action: SimulationAction) => {
    setBusy(true);
    setFeedback(null);
    setConfirmAction(null);
    try {
      const res = await controlMatchSimulation(matchId, action);
      setFeedback({
        kind: 'ok',
        text: `Simulator ${res.action} complete (running: ${res.running ? 'yes' : 'no'}${res.seq !== null ? `, seq #${res.seq}` : ''}).`,
      });
      onActionComplete?.();
    } catch (err) {
      setFeedback({
        kind: 'err',
        text: err instanceof ApiClientError ? err.message : 'Unable to execute simulator action.',
      });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="rounded-lg border border-pitch/35 bg-surface p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-xs font-semibold text-text-primary">
          <ShieldCheck className="h-4 w-4 text-pitch" strokeWidth={1.75} />
          Admin Simulator Controls
        </div>
        <span className="font-mono text-[10px] uppercase text-text-muted">
          {simulatorRunning ? 'Running' : 'Paused'}
        </span>
      </div>

      {confirmAction ? (
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-md border border-amber-500/40 bg-amber-950/30 px-3 py-2 text-xs text-amber-100">
          <span>
            Confirm action: <strong className="font-mono uppercase">{confirmAction}</strong>{' '}
            simulator?
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={() => void executeAction(confirmAction)}
              className="rounded bg-pitch px-2.5 py-1 text-[11px] font-medium text-canvas disabled:opacity-50"
            >
              Confirm
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => setConfirmAction(null)}
              className="rounded border border-border-strong px-2.5 py-1 text-[11px] text-text-primary"
            >
              Cancel
            </button>
          </div>
        </div>
      ) : (
        <div className="mt-3 flex flex-wrap gap-2">
          <button
            type="button"
            disabled={busy || simulatorRunning}
            onClick={() => setConfirmAction('start')}
            className="inline-flex items-center gap-1.5 rounded-md border border-pitch/45 bg-pitch-soft/30 px-3 py-1.5 text-xs font-medium text-pitch hover:bg-pitch-soft/50 disabled:opacity-40"
          >
            {busy ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Play className="h-3.5 w-3.5" />
            )}
            Start
          </button>
          <button
            type="button"
            disabled={busy || !simulatorRunning}
            onClick={() => setConfirmAction('stop')}
            className="inline-flex items-center gap-1.5 rounded-md border border-red-500/40 bg-red-950/30 px-3 py-1.5 text-xs font-medium text-red-200 hover:bg-red-950/50 disabled:opacity-40"
          >
            <Square className="h-3.5 w-3.5" />
            Stop
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => setConfirmAction('step')}
            className="inline-flex items-center gap-1.5 rounded-md border border-border-strong bg-surface-elevated px-3 py-1.5 text-xs font-medium text-text-primary hover:bg-canvas disabled:opacity-40"
          >
            <StepForward className="h-3.5 w-3.5" />
            Step 1 ball
          </button>
        </div>
      )}

      {feedback ? (
        <p
          role={feedback.kind === 'err' ? 'alert' : 'status'}
          className={`mt-2.5 text-xs ${feedback.kind === 'err' ? 'text-red-300' : 'text-pitch'}`}
        >
          {feedback.text}
        </p>
      ) : null}
    </div>
  );
}
