# Krikbuzz Live

Production-oriented real-time cricket platform with AI-powered features.

This repository currently includes:

- **Part 1 (Foundation):** pnpm monorepo, shared TypeScript contracts, Docker Compose infrastructure, validated env config, Express API health endpoint, Next.js App Router shell, and [architecture documentation](docs/architecture.md).
- **Part 2 (Auth, Authorization & Database):** Normalized PostgreSQL/Prisma schema, migrations, idempotent seed scripts, Argon2id password hashing, HS256 JWT + HttpOnly cookie auth, Redis-backed logout revocation & rate limiting, RBAC middleware, profile APIs, and functional `/login`, `/signup`, and `/profile` pages.

See:

- [docs/architecture.md](docs/architecture.md) — system architecture, replay & scalability plan
- [docs/database.md](docs/database.md) — ER diagram, models, constraints, migrations & seeding
- [docs/authentication.md](docs/authentication.md) — auth flows, JWT/cookie strategy, RBAC & admin provisioning

## Quick Start

1. **Copy environment template**

   ```bash
   cp .env.example .env
   ```

   Configure `POSTGRES_PASSWORD`, `DATABASE_URL`, and `JWT_SECRET` in `.env`. AI API keys remain optional.

2. **Install dependencies**

   ```bash
   pnpm install
   ```

3. **Start PostgreSQL & Redis**

   ```bash
   pnpm docker:up
   pnpm docker:ps
   ```

4. **Apply migrations, seed data & generate Prisma client**

   ```bash
   pnpm db:migrate:deploy
   pnpm db:generate
   pnpm db:seed
   ```

   To provision an admin user, set `ADMIN_EMAIL` and `ADMIN_PASSWORD` in `.env` and run `pnpm db:seed:admin`.

5. **Run development servers**

   ```bash
   pnpm dev
   ```

   - Web app: `http://localhost:3000`
   - API health: `http://localhost:4000/api/health`

## Common Scripts

| Command                               | Description                                                           |
| ------------------------------------- | --------------------------------------------------------------------- |
| `pnpm dev`                            | Run shared watcher, API, and web dev servers                          |
| `pnpm build`                          | Build `@krikbuzz/shared`, `@krikbuzz/api`, and `@krikbuzz/web`        |
| `pnpm typecheck`                      | Build shared contracts and run TypeScript checks across workspace     |
| `pnpm lint`                           | Run ESLint across the repository                                      |
| `pnpm format:check`                   | Check Prettier formatting                                             |
| `pnpm test`                           | Run Vitest suites (API DB tests use isolated `krikbuzz_test` DB)      |
| `pnpm db:validate`                    | Validate Prisma schema                                                |
| `pnpm db:migrate`                     | Create/apply development migration                                    |
| `pnpm db:migrate:deploy`              | Apply committed migrations non-destructively                          |
| `pnpm db:seed`                        | Seed demo teams, players, `demo` match, innings 1, and optional admin |
| `pnpm db:seed:admin`                  | Provision admin account from `ADMIN_EMAIL` / `ADMIN_PASSWORD`         |
| `pnpm docker:up` / `pnpm docker:down` | Manage PostgreSQL and Redis containers                                |

## Implemented vs Placeholder Routes (`apps/web`)

- **Implemented (Part 2):** `/login`, `/signup`, `/profile`
- **Placeholders (Part 3+):** `/`, `/matches`, `/matches/[id]`, `/predictions`, `/leaderboard`, `/fan-zone`
