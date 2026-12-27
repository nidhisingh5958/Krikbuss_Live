# Load Test Results — Krikbuzz Live (Part 9)

Date: 2026-12-27

## Test Environment

- **Tool:** Custom Node.js WebSocket client harness (`apps/api/scripts/load-test-ws.mjs`) + Node.js `fetch` concurrent REST benchmark
- **API Build:** Production compiled `apps/api/dist/server.js` (`PORT=4098`)
- **Database:** Docker `postgres:16-alpine` (`krikbuzz_test`, isolated from dev DB)
- **Redis:** Docker `redis:7-alpine` (host port `6380`)
- **Simulator:** Enabled (`SIMULATOR_ENABLED=true`, `SIMULATOR_INTERVAL_MS=600` for high ball cadence during test)
- **AI Worker:** Disabled (`AI_WORKER_ENABLED=false`) because no live LLM API keys are configured locally

---

## Scenario A — 50 Concurrent Fans (+ 10 Live Reconnects)

| Metric                      | Measured Value | Target    | Status |
| --------------------------- | -------------: | --------- | ------ |
| Clients requested           |             50 | >= 50     | PASS   |
| Total connection attempts   |   60 (50 + 10) | —         | —      |
| Connections succeeded       | 60 / 60 (100%) | 100%      | PASS   |
| Connections failed          |              0 | 0         | PASS   |
| Reconnections succeeded     |        10 / 10 | 100%      | PASS   |
| Replays completed           |             60 | —         | —      |
| Total balls received        |            640 | —         | —      |
| Duplicate ball events       |              0 | 0         | PASS   |
| Sequence gaps               |              0 | 0         | PASS   |
| Out-of-order events         |              0 | 0         | PASS   |
| Ball delivery latency (p50) |      **21 ms** | < 1000 ms | PASS   |
| Ball delivery latency (p95) |      **39 ms** | < 1000 ms | PASS   |
| Ball delivery latency (max) |      **41 ms** | < 1000 ms | PASS   |
| Test duration               |       7,635 ms | —         | —      |
| Client RSS memory           |        59.4 MB | —         | —      |
| Client CPU (user / sys)     |    108 / 20 ms | —         | —      |

## Scenario B — 100 Concurrent Fans (+ 10 Live Reconnects)

| Metric                      |   Measured Value | Target    | Status |
| --------------------------- | ---------------: | --------- | ------ |
| Clients requested           |              100 | 100       | PASS   |
| Total connection attempts   |   110 (100 + 10) | —         | —      |
| Connections succeeded       | 110 / 110 (100%) | 100%      | PASS   |
| Connections failed          |                0 | 0         | PASS   |
| Reconnections succeeded     |          10 / 10 | 100%      | PASS   |
| Replays completed           |              110 | —         | —      |
| Total balls received        |            1,540 | —         | —      |
| Duplicate ball events       |                0 | 0         | PASS   |
| Sequence gaps               |                0 | 0         | PASS   |
| Out-of-order events         |                0 | 0         | PASS   |
| Ball delivery latency (p50) |        **24 ms** | < 1000 ms | PASS   |
| Ball delivery latency (p95) |        **35 ms** | < 1000 ms | PASS   |
| Ball delivery latency (max) |        **40 ms** | < 1000 ms | PASS   |
| Test duration               |         7,593 ms | —         | —      |
| Client RSS memory           |          62.7 MB | —         | —      |
| Client CPU (user / sys)     |      149 / 29 ms | —         | —      |

## Scenario C — Concurrent REST API Latency (100 Requests)

Endpoints sampled uniformly: `/api/health`, `/api/matches`, `/api/matches/demo`, `/api/matches/demo/commentary`, `/api/leaderboard`.

| Metric      | Measured Value | Target   | Status |
| ----------- | -------------: | -------- | ------ |
| Total reqs  |            100 | —        | —      |
| Errors      |         0 (0%) | < 1%     | PASS   |
| p50 latency |    **71.5 ms** | —        | —      |
| p95 latency |   **104.4 ms** | < 500 ms | PASS   |
| p99 latency |   **105.4 ms** | —        | —      |
| Max latency |   **105.4 ms** | —        | —      |

## Server Readiness Snapshot (`/api/health/ready` Post-Load)

```json
{
  "status": "ok",
  "realtime": { "websocket": "ready", "redis": "connected" },
  "metrics": {
    "activeConnections": 0,
    "eventsPublished": 43,
    "eventsDelivered": 3080,
    "replaysCompleted": 170,
    "slowClientDisconnects": 0
  }
}
```

## Scenarios NOT RUN in This Environment

- **Distributed multi-host / 1,000+ fan benchmark:** Single-machine Docker environment; see `docs/SCALABILITY.md` for architecture beyond a single node.
- **Full mixed AI + live LLM traffic load:** No live Gemini/Groq/OpenRouter keys configured in local `.env`; AI pipeline resilience was verified via mocked-provider unit/integration tests.
- **Playwright headless browser load:** Playwright is not installed in this repository.
