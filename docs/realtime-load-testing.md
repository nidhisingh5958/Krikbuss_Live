# Krikbuzz Live — Real-Time Load Testing

The repeatable WebSocket load test lives at [load-test-ws.mjs](file:///Volumes/DevSSD/Developer/apply_tasks/Krikbuss_Live/apps/api/scripts/load-test-ws.mjs).

## What It Tests

- Opens **50 concurrent WebSocket clients** watching `demo` (mix of fresh joins and `since=0` replay joins).
- Measures end-to-end delivery latency (`Date.now() - Date.parse(ball.createdAt)`).
- Intentionally disconnects a sample of clients mid-run and reconnects them with `since=<lastSeq>`.
- Asserts:
  - `connectionsFailed === 0`
  - `totalGaps === 0`
  - `totalDuplicates === 0`
  - `outOfOrderEvents === 0`
- Reports RSS memory usage, CPU time, reconnection success rate, replay completion count, and p50/p95/max delivery latency.

## Running Locally

Start PostgreSQL, Redis, and the API server (`pnpm dev` or `node apps/api/dist/server.js`), then run:

```bash
pnpm loadtest:ws
```

Optional environment overrides:

```bash
LOADTEST_WS_URL=ws://127.0.0.1:4000/ws \
LOADTEST_MATCH_ID=demo \
LOADTEST_CLIENTS=50 \
LOADTEST_DURATION_MS=8000 \
pnpm loadtest:ws
```
