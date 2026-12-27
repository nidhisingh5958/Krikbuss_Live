# Engineering Audit — Krikbuzz Live (Part 9)

Date: 2026-12-27

## Scope

Full repository review across Parts 1–8 covering:

- Cricket scoring engine (`cricket.rules.ts`, `cricket.scoring.ts`, `cricket.calculations.ts`)
- Database transactions, sequencing, and lifecycle hooks (`cricket.repository.ts`, `predictions/`, `chat/`)
- WebSocket gateway, replay algorithm, and Redis Pub/Sub (`realtime/`, `infrastructure/redis/`)
- AI commentary queue/worker & Ask the Match (`modules/ai/`)
- Next.js frontend state management, rendering, and memory safety (`apps/web/`)
- CI quality gates (`.github/workflows/ci.yml`)

---

## Findings & Fixes Applied

### 1. `RETIRED_HURT` counted as a team wicket in scorecard calculations

- **Severity:** High
- **Affected module:** `apps/api/src/modules/cricket/cricket.calculations.ts`
- **Root cause:** `applyDelivery()` correctly excluded `RETIRED_HURT` from `nextTotalWickets`, and `commentary.service.ts` excluded it from wicket aggregates, but `computeInningsScorecard()` unconditionally incremented `totalWickets += 1` and pushed a `fallOfWickets` entry whenever `ball.isWicket` was `true`.
- **Steps to reproduce:** Record a delivery with `isWicket: true, wicketType: 'RETIRED_HURT'` and compute the innings scorecard.
- **Fix applied:** Guarded `totalWickets += 1`, `outStat.isOut = true`, and `fallOfWickets.push(...)` with `const countsAsWicket = ball.wicketType !== 'RETIRED_HURT'`.
- **Verification:** PASS — regression test added in `apps/api/src/__tests__/cricket-invariants-and-races.test.ts` plus 25-seed randomized full-innings invariant test.

### 2. WebSocket replay transitioned to `live` after backpressure send failure

- **Severity:** High
- **Affected module:** `apps/api/src/realtime/websocket.replay.ts`
- **Root cause:** When `sendJson()` returned `false` (outgoing buffer exceeded `WS_MAX_BUFFERED_BYTES`) during historical replay, the loop executed `break` and still proceeded to set `conn.mode = 'live'` and emit `replay.complete`, potentially masking an incomplete catch-up on a slow consumer.
- **Fix applied:** Changed `break` to `return` so a backpressured replay does not claim `replay.complete` or transition prematurely into `live`.
- **Verification:** PASS — typechecked, built, and regression suite passes (`websocket-realtime.test.ts` + 50/100-client load tests).

### 3. N+1 database queries in `listMatches()`

- **Severity:** Medium
- **Affected module:** `apps/api/src/modules/cricket/cricket.service.ts`
- **Root cause:** `listMatches()` ran a `prisma.innings.findMany()` (and fallback `prisma.matchCycle.findUnique()`) query inside a `for (const match of matches)` loop (`1 + 2N` round trips as fixture count grows).
- **Fix applied:** Eager-loaded `cycles -> innings -> battingTeam` directly in the single `prisma.match.findMany()` query.
- **Verification:** PASS — verified via `matches-simulator.test.ts` and concurrent REST latency test (`p95 = 104.4 ms`, 0 errors).

### 4. Unbounded client-side `aiCommentaries` map during long live sessions

- **Severity:** Medium
- **Affected module:** `apps/web/components/match-scoreboard.tsx`
- **Root cause:** `aiCommentaries` keyed by `ballId` appended every incoming `commentary.generated` event for the lifetime of the cycle without pruning (unlike `recentBalls`, which is capped at 24).
- **Fix applied:** Pruned `aiCommentaries` to the most recent 150 entries on update and cleared it when switching `matchId` or `activeCycleId`.
- **Verification:** PASS — web typecheck, lint, tests (10/10), and production build succeeded.

---

## Remaining Engineering Risks

| Risk                                                      | Severity | Status / Mitigation                                                                                                                      |
| --------------------------------------------------------- | -------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| Redis Pub/Sub is non-durable                              | Medium   | Mitigated by PostgreSQL source-of-truth replay (`GET /api/matches/:id/balls?since=`) and `Commentary` durable outbox + periodic sweeper. |
| No automated Playwright browser E2E run in this env       | Medium   | Not run — headless browser tooling is not installed in the workspace. Component tests (jsdom) and live HTTP/WS integration tests pass.   |
| `react-hooks` / `act(...)` stderr warnings in 2 RTL tests | Low      | Tests pass 10/10; warnings originate from async state resolution inside `AskMatchPanel` and `AdminSimulatorControls` tests.              |
| Single-region Docker PostgreSQL & Redis                   | Low      | Expected for local/staging setup; production horizontal plan is documented in `docs/SCALABILITY.md`.                                     |
