# Krikbuzz Live — WebSocket Protocol Specification

Endpoint: `ws://<host>:<port>/ws?matchId=<id>[&since=<seq>][&ticket=<ticket>]`

All messages are UTF-8 JSON objects. Connections are **read-only**.

## Server → Client Messages

### `connected`

Sent immediately once the upgrade succeeds and the authoritative high-water sequence is read.

```json
{
  "type": "connected",
  "matchId": "demo",
  "lastSeq": 125,
  "serverTime": "2026-12-24T18:20:00.000Z"
}
```

### `ball`

Sent for both replayed deliveries (`replayed: true`) and live deliveries.

```json
{
  "type": "ball",
  "eventId": "uuid",
  "matchId": "demo",
  "cycleId": "cycle-uuid",
  "seq": 126,
  "ball": {
    "id": "ball-uuid",
    "matchId": "demo",
    "cycleId": "cycle-uuid",
    "inningsId": "innings-uuid",
    "inningsNumber": 1,
    "seq": 126,
    "overNumber": 20,
    "ballNumber": 1,
    "deliveryNumber": 1,
    "batter": { "id": "p1", "name": "Rohan Mehta" },
    "bowler": { "id": "p2", "name": "Connor Reid" },
    "batRuns": 4,
    "extraRuns": 0,
    "totalRuns": 4,
    "extraType": "NONE",
    "isLegal": true,
    "isWicket": false,
    "createdAt": "2026-12-24T18:20:02.000Z"
  },
  "scorecard": {},
  "serverTime": "2026-12-24T18:20:02.005Z"
}
```

### `replay.complete`

Signals that all missed balls and any concurrent live deliveries buffered during replay have been flushed in ascending order; the client is now in `live` mode.

```json
{
  "type": "replay.complete",
  "matchId": "demo",
  "fromSeq": 125,
  "toSeq": 129,
  "count": 4,
  "serverTime": "2026-12-24T18:20:02.012Z"
}
```

### `pong` & `error`

```json
{ "type": "pong", "serverTime": "2026-12-24T18:20:05.000Z" }
```

```json
{ "type": "error", "code": "INVALID_MATCH", "message": "The requested match does not exist." }
```

## Client → Server Messages

Only `{ "type": "ping" }` is accepted. Any other JSON payload returns `READ_ONLY_CONNECTION`; invalid JSON returns `INVALID_JSON`.

## Authentication & Security Policy

- **Public read-only feeds:** Anonymous viewers may connect to watch public matches like `demo`.
- **Authenticated viewers:** Supply either the `HttpOnly` `krikbuzz_token` cookie OR a short-lived single-use ticket (`?ticket=<ticket>`) obtained from `POST /api/auth/ws-ticket` (30s TTL in Redis, consumed atomically via `GETDEL`). Long-lived JWTs are never required in URLs.
- **Origin policy:** Requests with an `Origin` header must match `WEB_URL` or are rejected with HTTP `403`.
- **Close codes:** `4001` unauthorized, `4002` invalid match/query, `4003` connection limit, `4004` slow consumer, `4006` invalid message.
