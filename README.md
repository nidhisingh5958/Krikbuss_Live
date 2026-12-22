# Krikbuzz Live

Production-oriented real-time cricket platform with AI-powered features.

This repository currently contains **Part 1 (Project Foundation)**: the pnpm monorepo structure, shared TypeScript contracts, Docker Compose infrastructure, validated environment configuration, Express API health foundation, Next.js App Router shell, and system architecture documentation.

See [docs/architecture.md](docs/architecture.md) for the full technical architecture, event flow, replay strategy, and 100k-user scalability plan.

## Repository Layout

```text
krikbuzz-live/
├── apps/
│   ├── web/            # Next.js (App Router, Tailwind v4, TanStack Query, Zustand, Framer Motion)
│   └── api/            # Express API (TypeScript, Prisma, PostgreSQL, Redis, ws)
├── packages/
│   └── shared/         # Shared domain types, WebSocket event envelope, Zod schemas
├── docs/
│   └── architecture.md # Architecture & scalability specification
├── docker-compose.yml  # PostgreSQL 16 + Redis 7 with health checks & persistent volumes
├── package.json
├── pnpm-workspace.yaml
└── .env.example
```

## Prerequisites

- Node.js `>= 20`
- pnpm `>= 9`
- Docker & Docker Compose

## Quick Start

1. **Copy environment template**

   ```bash
   cp .env.example .env
   ```

   Update `POSTGRES_PASSWORD`, `DATABASE_URL`, and `JWT_SECRET` in `.env` with local values. AI API keys (`GEMINI_API_KEY`, `GROQ_API_KEY`, `OPENROUTER_API_KEY`) are optional for startup.

2. **Install dependencies**

   ```bash
   pnpm install
   ```

3. **Start infrastructure (PostgreSQL & Redis)**

   ```bash
   pnpm docker:up
   pnpm docker:ps
   ```

4. **Generate Prisma client & run development servers**

   ```bash
   pnpm db:generate
   pnpm dev
   ```

   - Web shell: `http://localhost:3000`
   - API health: `http://localhost:4000/api/health` (`{ "status": "ok" }`)

## Common Scripts

| Command             | Description                                                       |
| ------------------- | ----------------------------------------------------------------- |
| `pnpm dev`          | Run shared watcher, API, and web dev servers in parallel          |
| `pnpm dev:web`      | Run Next.js frontend only                                         |
| `pnpm dev:api`      | Run Express backend only                                          |
| `pnpm build`        | Build `@krikbuzz/shared`, `@krikbuzz/api`, and `@krikbuzz/web`    |
| `pnpm typecheck`    | Build shared contracts and run TypeScript checks across workspace |
| `pnpm lint`         | Run ESLint across the repository                                  |
| `pnpm format:check` | Verify Prettier formatting                                        |
| `pnpm test`         | Run Vitest unit and integration tests                             |
| `pnpm docker:up`    | Start PostgreSQL and Redis containers                             |
| `pnpm docker:down`  | Stop Docker Compose services                                      |

## Placeholder Routes (`apps/web`)

`/` · `/matches` · `/matches/[id]` · `/predictions` · `/leaderboard` · `/fan-zone` · `/profile` · `/login` · `/signup`

No live scores, simulated match feeds, or fake user data are included in Part 1.
