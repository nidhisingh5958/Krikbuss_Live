import Link from 'next/link';
import { ApiStatusPill } from './api-status-pill';

export function SiteFooter() {
  return (
    <footer className="border-t border-border-subtle bg-canvas">
      <div className="mx-auto flex max-w-7xl flex-col items-start justify-between gap-4 px-4 py-6 sm:flex-row sm:items-center sm:px-6 lg:px-8">
        <div className="flex flex-col gap-1">
          <p className="text-sm text-text-secondary">
            Krikbuzz Live &mdash; Part 1 foundation shell.
          </p>
          <p className="font-mono text-xs text-text-muted">
            No live match data is seeded or simulated in this phase.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-4">
          <ApiStatusPill />
          <Link
            href="/matches"
            className="text-xs text-text-secondary transition-colors hover:text-text-primary"
          >
            Matches
          </Link>
          <Link
            href="/predictions"
            className="text-xs text-text-secondary transition-colors hover:text-text-primary"
          >
            Predictions
          </Link>
          <Link
            href="/fan-zone"
            className="text-xs text-text-secondary transition-colors hover:text-text-primary"
          >
            Fan Zone
          </Link>
        </div>
      </div>
    </footer>
  );
}
