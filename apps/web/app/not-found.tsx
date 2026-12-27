import { ArrowLeft, Radio } from 'lucide-react';
import Link from 'next/link';

export default function NotFound() {
  return (
    <section className="mx-auto flex w-full max-w-xl flex-col items-center justify-center px-4 py-24 text-center">
      <span className="inline-flex h-12 w-12 items-center justify-center rounded-lg border border-pitch/40 bg-pitch-soft/40 text-pitch">
        <Radio className="h-6 w-6" strokeWidth={1.75} />
      </span>
      <p className="mt-5 font-mono text-xs uppercase tracking-wider text-pitch">404</p>
      <h1 className="mt-2 text-2xl font-semibold tracking-tight text-text-primary">
        Page not found
      </h1>
      <p className="mt-2 text-sm text-text-secondary">
        The match or page you requested does not exist or may have moved.
      </p>
      <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
        <Link
          href="/"
          className="inline-flex items-center gap-1.5 rounded-md bg-pitch px-4 py-2 text-sm font-medium text-canvas hover:opacity-90"
        >
          <ArrowLeft className="h-4 w-4" strokeWidth={1.75} />
          Back to home
        </Link>
        <Link
          href="/matches"
          className="rounded-md border border-border-strong bg-surface px-4 py-2 text-sm font-medium text-text-primary hover:bg-surface-elevated"
        >
          Browse matches
        </Link>
      </div>
    </section>
  );
}
