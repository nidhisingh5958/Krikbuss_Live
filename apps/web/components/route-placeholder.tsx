'use client';

import { motion } from 'framer-motion';
import { ArrowLeft, Construction } from 'lucide-react';
import Link from 'next/link';
import type { ReactNode } from 'react';

interface RoutePlaceholderProps {
  eyebrow: string;
  title: string;
  description: string;
  plannedCapabilities: string[];
  routeLabel: string;
  icon?: ReactNode;
  backHref?: string;
  backLabel?: string;
}

export function RoutePlaceholder({
  eyebrow,
  title,
  description,
  plannedCapabilities,
  routeLabel,
  icon,
  backHref = '/',
  backLabel = 'Back to overview',
}: RoutePlaceholderProps) {
  return (
    <motion.section
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
      className="mx-auto w-full max-w-4xl px-4 py-12 sm:px-6 lg:px-8"
    >
      <Link
        href={backHref}
        className="mb-8 inline-flex items-center gap-1.5 text-sm text-text-secondary transition-colors hover:text-text-primary"
      >
        <ArrowLeft className="h-4 w-4" strokeWidth={1.75} />
        {backLabel}
      </Link>

      <div className="rounded-lg border border-border-subtle bg-surface p-6 sm:p-8">
        <div className="mb-6 flex flex-wrap items-center justify-between gap-3 border-b border-border-subtle pb-5">
          <div className="flex items-center gap-3">
            <span className="inline-flex h-10 w-10 items-center justify-center rounded-md border border-border-strong bg-surface-elevated text-pitch">
              {icon ?? <Construction className="h-5 w-5" strokeWidth={1.75} />}
            </span>
            <div>
              <p className="font-mono text-xs uppercase tracking-wider text-pitch">{eyebrow}</p>
              <p className="font-mono text-xs text-text-muted">{routeLabel}</p>
            </div>
          </div>

          <span className="rounded-md border border-border-strong bg-surface-elevated px-2.5 py-1 font-mono text-xs text-text-secondary">
            Placeholder &middot; Part 1
          </span>
        </div>

        <h1 className="text-3xl font-semibold tracking-tight text-text-primary sm:text-4xl">
          {title}
        </h1>
        <p className="mt-3 max-w-[65ch] text-base leading-relaxed text-text-secondary">
          {description}
        </p>

        <div className="mt-8 border-t border-border-subtle pt-6">
          <h2 className="font-mono text-xs uppercase tracking-wider text-text-muted">
            Planned in upcoming phases
          </h2>
          <ul className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
            {plannedCapabilities.map((item) => (
              <li
                key={item}
                className="flex items-start gap-2.5 rounded-md border border-border-subtle bg-surface-elevated/60 px-3.5 py-2.5 text-sm text-text-secondary"
              >
                <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-pitch" />
                <span>{item}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </motion.section>
  );
}
