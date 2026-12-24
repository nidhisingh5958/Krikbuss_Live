# Krikbuzz Live

Production-oriented real-time cricket platform with AI-powered features.

Implemented phases:

- **Part 1 (Foundation):** pnpm monorepo, shared TypeScript contracts, Docker Compose infrastructure, validated env config, Express API health endpoint, Next.js App Router shell.
- **Part 2 (Auth, Authorization & Database):** Normalized PostgreSQL/Prisma schema, migrations, idempotent seeds, Argon2id hashing, HS256 JWT + HttpOnly cookie auth, Redis-backed logout revocation & rate limiting, live DB-checked RBAC, profile APIs, and functional `/login`, `/signup`, `/profile` pages.
- **Part 3 (Cricket Engine & Live Simulator):** Pure mathematically accurate cricket scoring engine, atomic monotonic ball sequence persistence, infinite `MatchCycle` demo match (`id = "demo"`), distributed DB-locked simulator, internal `ball.created` event bus, matches/ball-history/admin-simulate APIs, and live match directory + scoreboard pages.
- **Part 4 (WebSocket Real-Time Infrastructure):** `ws` gateway at `/ws` with Redis Pub/Sub cross-instance fan-out, race-condition-proof sequence replay, short-lived WS tickets (`POST /api/auth/ws-ticket`), heartbeats, backpressure protection, `/api/health/ready` readiness endpoint, frontend `useMatchSocket` hook (no polling!), and 50-client load-test script.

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
