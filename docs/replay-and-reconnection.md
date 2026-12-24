# Krikbuzz Live — Replay & Reconnection Design

## Server-Side Replay Algorithm (`websocket.replay.ts`)

To eliminate the race condition where a live ball commits while replay is running:

1. Register the socket in `mode = 'replaying'` **before** querying PostgreSQL.
2. Subscribe to the Redis channel `krikbuzz:match:{matchId}:balls` **before** capturing `lastBallSeq`.
3. Any live ball arriving while replay executes is stored inside `conn.replayBuffer` keyed by `seq` instead of being transmitted out of order.
4. Capture authoritative `highWaterSeq = match.lastBallSeq` from PostgreSQL and emit `connected`.
5. If `since !== undefined && since < highWaterSeq`, stream persisted rows `WHERE matchId = ? AND seq > since AND seq <= highWaterSeq ORDER BY seq ASC` in bounded pages of `200`.
6. Drain `conn.replayBuffer` sorted by ascending `seq`:
   - Ignore duplicates (`seq <= conn.lastSentSeq`).
   - If a gap appears (`buffered.seq > conn.lastSentSeq + 1`), catch up the missing range from PostgreSQL first.
7. Repeat until buffer is empty, set `conn.mode = 'live'`, and emit `replay.complete`.

No arbitrary `sleep()` delays are used anywhere in the replay path.

## Client-Side Recovery (`useMatchSocket` + `match-socket-state.ts`)

- Tracks highest contiguous sequence `lastSeqRef`.
- **Duplicate suppression:** any `seq <= lastSeqRef` is discarded.
- **Gap recovery:** if `seq > lastSeqRef + 1`, the hook switches status to `RECONNECTING`, calls `GET /api/matches/:id/balls?since=<lastSeq>`, refreshes the authoritative scorecard snapshot, and returns to `LIVE`.
- **Reconnect backoff:** exponential delay `min(10s, 500ms * 2^attempt) + random(0..400ms)` up to 8 retries before marking `OFFLINE` (with a manual Reconnect button).
- **Cycle changes:** if a `demo` cycle completes and rolls to `cycleNumber + 1`, the hook detects `msg.cycleId !== currentCycleId` and fetches a clean snapshot so scorecards never mix cycles.
- **Status honesty:** the UI displays `LIVE` only after replay has caught up to `lastSeq`.
