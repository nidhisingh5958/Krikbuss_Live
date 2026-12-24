# Krikbuzz Live — Prediction WebSocket Events

Prediction lifecycle events are published through the **existing** Redis Pub/Sub channel (`krikbuzz:match:{matchId}:balls`) and WebSocket gateway (`/ws`) strictly **after** PostgreSQL commits.

They carry their own UUID `eventId` and timestamps and **never mix with cricket ball `seq` numbers**.

- **`prediction.locked`**: `{ type, eventId, matchId, cycleId, innings, over, serverTime }`
- **`prediction.over_scored`**: `{ type, eventId, matchId, cycleId, innings, over, actualRuns, actualBucket, serverTime }` (no private user picks exposed)
- **`leaderboard.updated`**: `{ type, eventId, matchId, cycleId, updatedAt }`

## Recovery After Reconnect

Clients deduplicate incoming prediction events by `eventId`, invalidate TanStack Query caches (`prediction-status`, `my-predictions`, `match-leaderboard`, `global-leaderboard`), and reconstruct authoritative state from REST endpoints after reconnecting.
