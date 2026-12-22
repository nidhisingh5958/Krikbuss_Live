'use client';

import { useApiHealth } from '@/hooks/useApiHealth';
import { cn } from '@/lib/cn';

export function ApiStatusPill() {
  const { data, isPending, isError } = useApiHealth();

  const label = isPending
    ? 'API: checking'
    : isError || data?.status !== 'ok'
      ? 'API: offline'
      : 'API: ok';

  const dotClass = isPending
    ? 'bg-zinc-400'
    : isError || data?.status !== 'ok'
      ? 'bg-amber-400'
      : 'bg-pitch';

  return (
    <span
      className={cn(
        'inline-flex items-center gap-2 rounded-md border border-border-subtle bg-surface px-2.5 py-1 font-mono text-xs text-text-secondary',
      )}
      aria-live="polite"
    >
      <span className={cn('h-1.5 w-1.5 rounded-full', dotClass)} />
      {label}
    </span>
  );
}
