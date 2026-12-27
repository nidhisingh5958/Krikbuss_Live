# Monitoring and Alerting — Krikbuzz Live (Part 10)

## Health & Readiness Endpoints

- **Liveness:** `GET /api/health` — returns `{ "status": "ok" }` (`200`) or `{ "status": "degraded" }` (`503`).
- **Readiness & Telemetry:** `GET /api/health/ready` — returns live status plus counters (no secrets or internal URLs):
  - `realtime`: `websocket` (`ready`/`stopped`), `redis` (`connected`/`disconnected`)
  - `metrics`: `activeConnections`, `eventsPublished`, `eventsDelivered`, `replaysCompleted`, `slowClientDisconnects`
  - `ai`: `commentaryGenerated`, `commentaryFailed`, `commentaryRetries`, `askRequests`, `askErrors`, `workerRunning`
  - `simulator`: `matchId`, `running`, `hasLock`, `ballsGenerated`, `generationFailures`, `lastBallAt`

## Structured Logging

All backend logs use `pino` JSON format with `requestId`, severity, service context, and match/job identifiers. Never logged: passwords, JWTs, API keys, full `Authorization` headers, or raw user prompts/chat bodies on provider failures.

## Recommended Alert Rules

| Alert                        | Condition                                               | Severity | Action                                          |
| ---------------------------- | ------------------------------------------------------- | -------- | ----------------------------------------------- |
| API Down                     | `GET /api/health` fails for > 60s                       | Critical | Page on-call; check container restarts / logs.  |
| DB / Redis Unavailable       | `GET /api/health/ready` returns `503` for > 60s         | Critical | Check managed DB/Redis status & pool limits.    |
| Demo Simulator Stalled       | `simulator.lastBallAt` older than 30s (when enabled)    | High     | Check `SimulatorLock` row and API logs.         |
| Simulator Errors             | `simulator.generationFailures` increases                | High     | Inspect match/innings state & DB transactions.  |
| Commentary Worker Down       | `ai.workerRunning == false` when `AI_WORKER_ENABLED=true`| High    | Restart worker process; outbox recovers jobs.   |
| High Commentary Failures     | Failure rate > 10% over 5m                              | Warning  | Verify AI provider quota/status & key validity. |
| High REST Error Rate         | 5xx rate > 1% over 5m                                   | Critical | Inspect structured logs by `requestId`.         |
| Slow Client Disconnect Spike | `slowClientDisconnects` spikes rapidly                  | Warning  | Inspect network egress / client buffer limits.  |
