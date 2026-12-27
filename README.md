# Krikbuzz Live

Production-oriented real-time cricket platform with AI-powered features.

Implemented phases:

- **Part 1 (Foundation):** pnpm monorepo, shared TypeScript contracts, Docker Compose infrastructure, validated env config, Express API health endpoint, Next.js App Router shell.
- **Part 2 (Auth, Authorization & Database):** Normalized PostgreSQL/Prisma schema, migrations, idempotent seeds, Argon2id hashing, HS256 JWT + HttpOnly cookie auth, Redis-backed logout revocation & rate limiting, live DB-checked RBAC, profile APIs, and functional `/login`, `/signup`, `/profile` pages.
- **Part 3 (Cricket Engine & Live Simulator):** Pure mathematically accurate cricket scoring engine, atomic monotonic ball sequence persistence, infinite `MatchCycle` demo match (`id = "demo"`), distributed DB-locked simulator, internal `ball.created` event bus, matches/ball-history/admin-simulate APIs, and live match directory + scoreboard pages.
- **Part 4 (WebSocket Real-Time Infrastructure):** `ws` gateway at `/ws` with Redis Pub/Sub cross-instance fan-out, race-condition-proof sequence replay, short-lived WS tickets (`POST /api/auth/ws-ticket`), heartbeats, backpressure protection, `/api/health/ready` readiness endpoint, frontend `useMatchSocket` hook (no polling!), and 50-client load-test script.
- **Part 5 (Predictions & Leaderboard):** Over-by-over run predictions (`0-5` / `6-10` / `11+`), transactional locking on delivery #1 (incl. wides/no-balls), idempotent scoring (`+10` / `+3` / `0`), Redis-cached competition-ranked match & global leaderboards, real-time WS prediction events, live `PredictionCard` on `/matches/[id]`, `/predictions` history page, and `/leaderboard` UI.
- **Part 6 (Fan Chat & AI Moderation):** Real-time moderated fan chat reusing `/ws` & Redis Pub/Sub, atomic Redis Lua rate limiting (`5 msgs / 10s / user`), deterministic safety pre-checks + Gemini/Groq/OpenRouter `ModerationProvider` abstraction (strict fail-closed HTTP `503`), soft deletion with WS `chat.deleted`, `/fan-zone` room, live chat panel on `/matches/[id]`, and admin-only `/admin/moderation` view.
- **Part 7 (AI Commentary & Ask the Match):** Provider-independent Gemini/Groq/OpenRouter AI layer, transactional `Commentary` outbox (`PENDING` -> `GENERATED` | `FAILED`) + BullMQ Redis worker with idempotency, retries/backoff & outbox sweeper, post-commit WS `commentary.generated` events (separate from ball `seq`), commentary history/recovery REST APIs, grounded & rate-limited `POST /api/matches/:id/ask` with prompt-injection defense and zero fabricated fallbacks, optional async `InningsSummary`, live AI commentary in ball-by-ball timeline, and interactive `AskMatchPanel` on `/matches/[id]`.
- **Part 8 (Complete Frontend & UI Polish):** Production-ready dark broadcast UI with reusable skeletons & `TeamCrest`, responsive mobile bottom navigation bar, live-API-connected Homepage (`/`), searchable/filterable `/matches` directory, upgraded Live Match Centre (Current Over visualization, tabbed Batting/Bowling scorecard, AI commentary pending/generated/failed states, admin-only simulator controls with confirmation, `aria-live` wicket/boundary announcements), enhanced `AskMatchPanel` with Q&A history, Profile prediction performance stats, reduced-motion & `:focus-visible` accessibility, and React Testing Library component tests.
- **Part 9 (Testing, Load Testing, Security & Performance):** `RETIRED_HURT` scorecard fix, backpressured replay safety fix, N+1 `listMatches()` fix, bounded client commentary cache, property-based cricket invariants & concurrency race tests, GitHub Actions CI workflow, `pnpm audit`, and real 50/100-fan WS + REST load tests.
- **Part 10 (Production Packaging, Monitoring & Release):** Multi-stage non-root Dockerfiles (`apps/api/Dockerfile`, `apps/web/Dockerfile`), `.dockerignore`, `docker-compose.prod.yml` with controlled one-shot `migrate` container, simulator telemetry on `GET /api/health/ready`, Next.js `icon.svg`/`not-found.tsx`/`error.tsx`/`robots.ts`/`sitemap.ts`/OG metadata, verified `pg_dump`/`pg_restore` backup test, and complete operational docs.

## Documentation

- [docs/architecture.md](docs/architecture.md) — system architecture, replay & scalability plan
- [docs/database.md](docs/database.md) — ER diagram, models, constraints & migrations
- [docs/authentication.md](docs/authentication.md) — auth flows, JWT/cookie strategy, RBAC & admin provisioning
- [docs/cricket-engine.md](docs/cricket-engine.md) — scoring engine, atomic sequencing & `ball.created` events
- [docs/scoring-rules.md](docs/scoring-rules.md) — legal/illegal deliveries, overs math, wickets & strike rotation
- [docs/simulator.md](docs/simulator.md) — simulator config, probability model, match cycles & restart safety
- [docs/api-matches.md](docs/api-matches.md) — `/api/matches` request/response examples
- [docs/realtime-architecture.md](docs/realtime-architecture.md) — WebSocket + Redis Pub/Sub architecture
- [docs/websocket-protocol.md](docs/websocket-protocol.md) — WS messages, auth tickets, origin & close codes
- [docs/replay-and-reconnection.md](docs/replay-and-reconnection.md) — race-condition-proof replay & gap recovery
- [docs/redis-pubsub.md](docs/redis-pubsub.md) — channel naming, refcounting & outage fallback
- [docs/realtime-load-testing.md](docs/realtime-load-testing.md) — running the 50-client WS load test
- [docs/predictions.md](docs/predictions.md) — prediction buckets, endpoints & DB constraints
- [docs/prediction-scoring.md](docs/prediction-scoring.md) — exact/adjacent/incorrect scoring rules
- [docs/prediction-lifecycle.md](docs/prediction-lifecycle.md) — transactional locking & idempotency
- [docs/leaderboard.md](docs/leaderboard.md) — competition ranking, tie-breaking & caching
- [docs/prediction-events.md](docs/prediction-events.md) — WebSocket prediction events & recovery
- [docs/chat-architecture.md](docs/chat-architecture.md) — moderated chat pipeline & privacy
- [docs/chat-api.md](docs/chat-api.md) — chat & admin moderation endpoints
- [docs/moderation-policy.md](docs/moderation-policy.md) — allowed vs rejected policy & fail-closed rules
- [docs/moderation-provider.md](docs/moderation-provider.md) — Gemini/Groq/OpenRouter configuration
- [docs/chat-realtime.md](docs/chat-realtime.md) — chat WS events & history recovery
- [docs/ai-features.md](docs/ai-features.md) — AI provider layer, commentary queue/worker, Ask the Match grounding & security
- [docs/ENGINEERING_AUDIT.md](docs/ENGINEERING_AUDIT.md) — Part 9 correctness, concurrency & bug-fix audit
- [docs/SECURITY_AUDIT.md](docs/SECURITY_AUDIT.md) — security review & `pnpm audit` findings
- [docs/LOAD_TEST_RESULTS.md](docs/LOAD_TEST_RESULTS.md) — real 50/100-fan WS & REST benchmark results
- [docs/PERFORMANCE_REPORT.md](docs/PERFORMANCE_REPORT.md) — query, WS & Next.js bundle optimizations
- [docs/SCALABILITY.md](docs/SCALABILITY.md) — 100,000-fan horizontal scaling assessment
- [docs/PRODUCTION_READINESS.md](docs/PRODUCTION_READINESS.md) — release checklist & blockers
- [docs/PRODUCTION_ARCHITECTURE.md](docs/PRODUCTION_ARCHITECTURE.md) — target production topology
- [docs/ENVIRONMENT_VARIABLES.md](docs/ENVIRONMENT_VARIABLES.md) — full env spec & secret rotation
- [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) — Docker builds, CI/CD & rollback runbook
- [docs/MONITORING_AND_ALERTING.md](docs/MONITORING_AND_ALERTING.md) — metrics & alert rules
- [docs/DISASTER_RECOVERY.md](docs/DISASTER_RECOVERY.md) — backups, verified restore test & outage playbooks

## Quick Start

1. `cp .env.example .env` and configure `POSTGRES_PASSWORD`, `DATABASE_URL`, `JWT_SECRET`.
2. `pnpm install`
3. `pnpm docker:up`
4. Apply migrations, generate Prisma client & seed the 22-player `demo` match:
   ```bash
   set -a && source .env && set +a && pnpm db:migrate:deploy
   pnpm db:generate
   pnpm db:seed
   ```
5. Start the stack (`SIMULATOR_ENABLED=true`, `SIMULATOR_INTERVAL_MS=2500` by default):
   ```bash
   pnpm dev
   ```
   - Web app: `http://localhost:3000`
   - Matches list: `http://localhost:3000/matches`
   - Live demo scoreboard: `http://localhost:3000/matches/demo`
   - Demo match API: `http://localhost:4000/api/matches/demo`
   - Health check: `http://localhost:4000/api/health`

## Common Scripts

| Command              | Description                                                                      |
| -------------------- | -------------------------------------------------------------------------------- |
| `pnpm dev`           | Run shared watcher, API (with live `demo` simulator), and web dev servers        |
| `pnpm build`         | Build `@krikbuzz/shared`, `@krikbuzz/api`, and `@krikbuzz/web`                   |
| `pnpm typecheck`     | Build shared contracts and run TypeScript checks across workspace                |
| `pnpm lint`          | Run ESLint across the repository                                                 |
| `pnpm format:check`  | Check Prettier formatting                                                        |
| `pnpm test`          | Run Vitest suites (DB integration tests use isolated `krikbuzz_test` DB)         |
| `pnpm db:seed`       | Idempotently seed 2 teams, 22 players, match `demo`, cycle 1, and optional admin |
| `pnpm db:seed:admin` | Provision admin user from `ADMIN_EMAIL` / `ADMIN_PASSWORD`                       |
