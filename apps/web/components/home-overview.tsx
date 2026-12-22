'use client';

import { motion } from 'framer-motion';
import {
  Activity,
  ArrowRight,
  Database,
  Layers,
  MessageSquare,
  Radio,
  Sparkles,
  Trophy,
  UserCircle2,
} from 'lucide-react';
import Link from 'next/link';
import type { FoundationModuleInfo } from '@/types/navigation';

const FOUNDATION_MODULES: FoundationModuleInfo[] = [
  {
    title: 'Matches Directory',
    route: '/matches',
    description: 'Browse scheduled, live, and completed fixtures backed by PostgreSQL.',
    plannedPhase: 'Next phases',
  },
  {
    title: 'Match Center',
    route: '/matches/placeholder',
    description: 'Ball-by-ball timeline, innings summary, and WebSocket replay stream.',
    plannedPhase: 'Next phases',
  },
  {
    title: 'Predictions',
    route: '/predictions',
    description: 'Over-by-over outcome buckets settled deterministically from official balls.',
    plannedPhase: 'Next phases',
  },
  {
    title: 'Leaderboard',
    route: '/leaderboard',
    description: 'Aggregated prediction rankings and user accuracy statistics.',
    plannedPhase: 'Next phases',
  },
  {
    title: 'Fan Zone',
    route: '/fan-zone',
    description: 'Moderated match chat rooms fanned out over Redis Pub/Sub.',
    plannedPhase: 'Next phases',
  },
  {
    title: 'Account & Profile',
    route: '/profile',
    description: 'Authenticated fan profile, role permissions, and notification preferences.',
    plannedPhase: 'Next phases',
  },
];

const ARCHITECTURE_PILLARS = [
  {
    icon: Database,
    title: 'PostgreSQL Source of Truth',
    body: 'All official matches, innings, balls, predictions, and user records persist strictly in PostgreSQL via Prisma.',
  },
  {
    icon: Radio,
    title: 'Redis Event Distribution',
    body: 'Redis handles Pub/Sub fanout, ephemeral presence, rate limiting, and stream buffers for decoupled workers.',
  },
  {
    icon: Activity,
    title: 'WebSocket Replay Envelope',
    body: 'Every event carries a per-match sequence number so reconnecting clients can detect gaps and replay safely.',
  },
  {
    icon: Sparkles,
    title: 'Isolated AI Workers',
    body: 'Asynchronous AI commentary runs outside the scoring path and never mutates official cricket state.',
  },
];

const ROUTE_ICONS: Record<string, typeof Trophy> = {
  '/matches': Radio,
  '/matches/placeholder': Activity,
  '/predictions': Layers,
  '/leaderboard': Trophy,
  '/fan-zone': MessageSquare,
  '/profile': UserCircle2,
};

export function HomeOverview() {
  return (
    <div className="mx-auto w-full max-w-7xl px-4 py-12 sm:px-6 lg:px-8 lg:py-16">
      <motion.section
        initial={{ opacity: 0, y: 14 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
        className="grid grid-cols-1 items-end gap-10 border-b border-border-subtle pb-12 lg:grid-cols-12"
      >
        <div className="lg:col-span-8">
          <p className="font-mono text-xs uppercase tracking-wider text-pitch">
            Foundation &middot; Part 1
          </p>
          <h1 className="mt-4 text-4xl font-semibold tracking-tight text-text-primary sm:text-5xl lg:text-6xl">
            Real-time cricket platform architecture, ready to build on.
          </h1>
          <p className="mt-5 max-w-[60ch] text-base leading-relaxed text-text-secondary">
            This repository establishes the monorepo, shared TypeScript contracts, Express API
            health boundary, PostgreSQL and Redis infrastructure, and Next.js application shell.
          </p>
          <div className="mt-7 flex flex-wrap items-center gap-3">
            <Link
              href="/matches"
              className="inline-flex items-center gap-2 whitespace-nowrap rounded-md bg-pitch px-4 py-2.5 text-sm font-medium text-canvas transition-opacity hover:opacity-90 active:scale-[0.98]"
            >
              Explore routes
              <ArrowRight className="h-4 w-4" strokeWidth={1.75} />
            </Link>
            <Link
              href="/login"
              className="inline-flex items-center whitespace-nowrap rounded-md border border-border-strong bg-surface px-4 py-2.5 text-sm font-medium text-text-primary transition-colors hover:bg-surface-elevated"
            >
              Account shell
            </Link>
          </div>
        </div>

        <div className="lg:col-span-4">
          <div className="rounded-lg border border-border-subtle bg-surface p-5">
            <p className="font-mono text-xs uppercase tracking-wider text-text-muted">
              Current Milestone
            </p>
            <dl className="mt-4 space-y-3 text-sm">
              <div className="flex items-center justify-between border-b border-border-subtle pb-2.5">
                <dt className="text-text-secondary">Monorepo</dt>
                <dd className="font-mono text-xs text-text-primary">pnpm workspaces</dd>
              </div>
              <div className="flex items-center justify-between border-b border-border-subtle pb-2.5">
                <dt className="text-text-secondary">Shared Contracts</dt>
                <dd className="font-mono text-xs text-text-primary">@krikbuzz/shared</dd>
              </div>
              <div className="flex items-center justify-between border-b border-border-subtle pb-2.5">
                <dt className="text-text-secondary">Backend Health</dt>
                <dd className="font-mono text-xs text-pitch">GET /api/health</dd>
              </div>
              <div className="flex items-center justify-between">
                <dt className="text-text-secondary">Live Match Feeds</dt>
                <dd className="font-mono text-xs text-text-muted">Not started</dd>
              </div>
            </dl>
          </div>
        </div>
      </motion.section>

      <section className="py-12">
        <div className="mb-6">
          <p className="font-mono text-xs uppercase tracking-wider text-text-muted">
            Architecture Decisions
          </p>
          <h2 className="mt-2 text-2xl font-semibold tracking-tight text-text-primary">
            Core system boundaries
          </h2>
        </div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-4">
          {ARCHITECTURE_PILLARS.map((pillar) => {
            const Icon = pillar.icon;
            return (
              <article
                key={pillar.title}
                className="rounded-lg border border-border-subtle bg-surface p-5"
              >
                <Icon className="h-5 w-5 text-pitch" strokeWidth={1.75} />
                <h3 className="mt-4 text-sm font-semibold text-text-primary">{pillar.title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-text-secondary">{pillar.body}</p>
              </article>
            );
          })}
        </div>
      </section>

      <section className="border-t border-border-subtle py-12">
        <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="font-mono text-xs uppercase tracking-wider text-text-muted">
              App Router Shell
            </p>
            <h2 className="mt-2 text-2xl font-semibold tracking-tight text-text-primary">
              Scaffolded routes
            </h2>
          </div>
          <p className="font-mono text-xs text-text-muted">
            All routes are intentional placeholders awaiting Part 2+.
          </p>
        </div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
          {FOUNDATION_MODULES.map((mod) => {
            const Icon = ROUTE_ICONS[mod.route] ?? Radio;
            return (
              <Link
                key={mod.route}
                href={mod.route}
                className="group flex flex-col justify-between rounded-lg border border-border-subtle bg-surface p-5 transition-colors hover:border-border-strong hover:bg-surface-elevated"
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <Icon className="h-4 w-4 text-pitch" strokeWidth={1.75} />
                    <span className="font-mono text-xs text-text-muted">{mod.route}</span>
                  </div>
                  <h3 className="mt-4 text-base font-medium text-text-primary">{mod.title}</h3>
                  <p className="mt-1.5 text-sm leading-relaxed text-text-secondary">
                    {mod.description}
                  </p>
                </div>
                <span className="mt-5 inline-flex items-center gap-1 font-mono text-xs text-text-muted transition-colors group-hover:text-pitch">
                  Open placeholder
                  <ArrowRight className="h-3.5 w-3.5" strokeWidth={1.75} />
                </span>
              </Link>
            );
          })}
        </div>
      </section>
    </div>
  );
}
