# Backup & Disaster Recovery — Krikbuzz Live (Part 10)

## Recovery Objectives (Configured Targets)

- **RPO (PostgreSQL):** <= 5–15 minutes with managed PITR (<= 24h with daily snapshots only).
- **RTO (API / Web / Worker):** <= 5 minutes via container restart/rollback.
- **RTO (PostgreSQL full restore):** <= 30 minutes depending on database size.

*(Targets are operational design targets; actual cloud PITR SLA depends on the chosen hosting provider.)*

## Verified Local Backup & Restore Test (2026-12-27)

Tested against Docker `postgres:16-alpine` (`krikbuzz_test` → `krikbuzz_restore_verify`):

```bash
docker exec krikbuzz-postgres pg_dump -U krikbuzz -d krikbuzz_test -F c -f /tmp/krikbuzz_test_backup.dump
docker exec krikbuzz-postgres psql -U krikbuzz -d postgres -c "CREATE DATABASE krikbuzz_restore_verify;"
docker exec krikbuzz-postgres pg_restore -U krikbuzz -d krikbuzz_restore_verify --no-owner /tmp/krikbuzz_test_backup.dump
```

- **Result:** PASS — exact row count match across all verified tables:
  `matches=1, teams=4, players=25, balls=30, commentaries=30` (source and restored identical). Temporary database and dump file cleaned up afterward.

## Redis Recovery Model

- **Ephemeral (rebuilt automatically):** Pub/Sub subscriptions, leaderboard 30s cache, rate-limit windows, WS connection registry.
- **Durable recovery via PostgreSQL:** Missed live balls replay from `balls` table via `since=<seq>`; missed AI commentary jobs stay `status = 'PENDING'` in `commentaries` and are automatically re-enqueued by the worker outbox sweeper.

## Outage Playbooks

1. **API Crash:** Container orchestrator restarts pod; simulator resumes from persisted `matches.last_ball_seq` after acquiring `SimulatorLock`.
2. **Redis Outage:** API falls back to direct local WS delivery (`wsEventPublisher`); scoring and ball persistence continue unaffected. Once Redis returns, `redisSubscriber` auto-resubscribes and outbox sweeper re-enqueues pending commentary.
3. **AI Provider Outage:** Scoring and live WS ball delivery are unaffected. Commentary retries with backoff then marks `FAILED`. Ask Match and Chat Moderation fail safely with HTTP `503`.
4. **Simulator Crash / Stale Lock:** After `leaseExpiresAt` (15s TTL), a healthy replica acquires the lock and resumes from the exact persisted innings & sequence.
5. **Faulty Release:** Roll back to the previous immutable container tag (`docs/DEPLOYMENT.md`).
6. **Database Outage / Restore:** Restore latest `pg_dump` / PITR snapshot to a clean DB, verify row counts, run `prisma migrate status`, point `DATABASE_URL` to restored instance, restart API/workers.
