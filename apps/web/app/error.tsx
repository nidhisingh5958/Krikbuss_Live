'use client';

import { AlertCircle, RefreshCw } from 'lucide-react';
import Link from 'next/link';

export default function GlobalError({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <section className="mx-auto flex w-full max-w-xl flex-col items-center justify-center px-4 py-24 text-center">
      <AlertCircle className="h-10 w-10 text-red-400" strokeWidth={1.5} />
      <h1 className="mt-4 text-2xl font-semibold tracking-tight text-text-primary">
        Something went wrong
      </h1>
      <p className="mt-2 text-sm text-text-secondary">
        An unexpected error occurred while rendering this view. Please try again.
      </p>
      <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
        <button
          type="button"
          onClick={reset}
          className="inline-flex items-center gap-1.5 rounded-md bg-pitch px-4 py-2 text-sm font-medium text-canvas hover:opacity-90"
        >
          <RefreshCw className="h-4 w-4" strokeWidth={1.75} />
          Try again
        </button>
        <Link
          href="/"
          className="rounded-md border border-border-strong bg-surface px-4 py-2 text-sm font-medium text-text-primary hover:bg-surface-elevated"
        >
          Go home
        </Link>
      </div>
    </section>
  );
}
