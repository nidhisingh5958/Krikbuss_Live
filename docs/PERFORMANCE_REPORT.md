# Performance Report — Krikbuzz Live (Part 9)

Date: 2026-12-27

## Backend & Database Optimizations

1. **Eliminated N+1 query in `listMatches()` (`apps/api/src/modules/cricket/cricket.service.ts`)**
   - **Before:** 1 query for matches + up to `2 * N` follow-up queries (`matchCycle.findUnique` + `innings.findMany`) per match.
   - **After:** Single eager-loaded `prisma.match.findMany()` including active cycle, innings, and batting team.
   - **Measured result:** 100 concurrent REST requests across 5 endpoints achieved **p50 = 71.5 ms, p95 = 104.4 ms, p99 = 105.4 ms, 0% errors**.
2. **Pre-serialized WebSocket broadcast fanout**
   - Confirmed `websocket.server.ts` serializes each `ball` event JSON **once** per match per API instance before fanning out across all sockets in the room.
   - Measured delivery latency at 100 concurrent fans: **p50 = 24 ms, p95 = 35 ms, max = 40 ms**.
3. **Database indexes verified**
   - `balls`: unique `(matchId, seq)`, indexed `(inningsId, seq)`, `(cycleId, seq)`.
   - `predictions`: unique `(userId, matchId, cycleId, inningsId, overNumber)`, indexed `(inningsId, overNumber, status)`.
   - `chat_messages`: indexed `(matchId, moderationStatus, createdAt)`, `(matchId, cycleId, createdAt)`.
   - `commentaries`: unique `(ballId)`, indexed `(matchId, cycleId, ballSeq)`, `(status, updatedAt)`.
4. **Leaderboard caching**
   - Existing Redis 30s snapshot cache invalidated atomically on `over_scored` post-commit.

## Frontend Bundle & Runtime Optimizations

Production `next build` output (Next.js 15.5.31):

| Route               | Route JS | First Load JS |
| ------------------- | -------: | ------------: |
| `/`                 |  5.25 kB |        172 kB |
| `/matches`          |  4.33 kB |        172 kB |
| `/matches/[id]`     |  12.3 kB |        188 kB |
| `/predictions`      |  3.84 kB |        171 kB |
| `/leaderboard`      |  4.01 kB |        168 kB |
| `/fan-zone`         |  1.93 kB |        127 kB |
| `/profile`          |  6.65 kB |        174 kB |
| `/login`            |  4.73 kB |        164 kB |
| `/signup`           |  5.21 kB |        164 kB |
| `/admin/moderation` |  3.16 kB |        130 kB |
| Shared baseline     |        — |        103 kB |

- **Bounded live feed memory:** `recentBalls` capped at 24 items in `match-socket-state.ts`; `aiCommentaries` now capped at 150 entries in `match-scoreboard.tsx` and cleared on match/cycle switch.
- **Single WebSocket per match page:** One `useMatchSocket` hook feeds scoreboard, current over, predictions invalidation, chat events, and AI commentary updates with zero duplicate connections or polling loops on `/matches/[id]`.
- **Skeleton loaders & reduced motion:** Layout-matched skeletons prevent layout shift; global `prefers-reduced-motion` safeguards disable non-essential motion.

## Remaining Bottlenecks

- `getMatchDetails()` still computes scorecards by reading all balls in the active innings (`O(balls)` per innings — fine for T20 ~120 balls/innings, worth snapshotting for Test matches).
- `MatchesList` currently polls `GET /api/matches` every 5s; fine at modest scale, replaceable with a lightweight summary WS channel at higher concurrency.
