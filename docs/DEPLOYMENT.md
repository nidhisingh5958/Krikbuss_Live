# Deployment & Release Pipeline — Krikbuzz Live (Part 10)

## Container Builds

Both images use multi-stage builds, minimal Alpine runtime bases, `tini` PID 1 signal handling, non-root users, and zero baked-in secrets:

```bash
# Build API image (from repo root)
docker build -f apps/api/Dockerfile -t krikbuzz-api:latest .

# Build Web image (supply public production URLs at build time)
docker build -f apps/web/Dockerfile \
  --build-arg NEXT_PUBLIC_API_URL=https://api.your-domain.com \
  --build-arg NEXT_PUBLIC_WS_URL=wss://api.your-domain.com/ws \
  -t krikbuzz-web:latest .
```

## Production-Like Docker Compose Stack

```bash
# Validate config
docker compose -f docker-compose.prod.yml config --quiet

# Deploy stack (migrations run once in dedicated `migrate` container before `api` starts)
docker compose -f docker-compose.prod.yml up --build -d
```

First-time seed (idempotent — safe to re-run):

```bash
docker compose -f docker-compose.prod.yml exec api sh -c "cd apps/api && npx tsx prisma/seed.ts"
```

## CI/CD Release Sequence

1. Push to `main` triggers `.github/workflows/ci.yml`:
   - PostgreSQL 16 + Redis 7 service containers
   - `pnpm install --frozen-lockfile`
   - `pnpm db:generate && prisma migrate deploy`
   - `pnpm format:check`
   - `pnpm lint`
   - `pnpm typecheck`
   - `pnpm test`
   - `pnpm build`
   - `pnpm audit --prod --audit-level=high`
2. Build & push immutable commit-SHA-tagged Docker images (`krikbuzz-api:<sha>`, `krikbuzz-web:<sha>`).
3. Run controlled one-shot `prisma migrate deploy`.
4. Roll out API replicas & workers; wait for `GET /api/health/ready` → `200`.
5. Roll out Next.js frontend.
6. Run post-deploy smoke checks (`GET /api/health`, `GET /api/health/ready`, `GET /api/matches/demo`, `wss://.../ws?matchId=demo`, auth login, prediction window, chat).

## Rollback Procedure

1. Re-deploy previous immutable image tags (`krikbuzz-api:<prev-sha>`, `krikbuzz-web:<prev-sha>`).
2. Schema migrations should follow expand-and-contract so older API versions continue running safely during rollback.
3. Never run destructive `prisma migrate reset` on production data.
