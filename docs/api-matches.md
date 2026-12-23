# Krikbuzz Live — Matches API Reference

All match routes are mounted under `/api/matches`.

## `GET /api/matches`

Returns available matches with `demo` surfaced first when present.

Response (`200 OK`):

```json
{
  "matches": [
    {
      "id": "demo",
      "title": "Mumbai Strikers vs Sydney Comets — Demo T20",
      "venue": "Wankhede Stadium, Mumbai",
      "matchType": "T20",
      "maxOvers": 20,
      "status": "LIVE",
      "currentInnings": 1,
      "activeCycleNumber": 1,
      "lastBallSeq": 18,
      "teamA": {
        "id": "...",
        "name": "Mumbai Strikers",
        "shortName": "MUM",
        "country": "India",
        "logoUrl": null
      },
      "teamB": {
        "id": "...",
        "name": "Sydney Comets",
        "shortName": "SYD",
        "country": "Australia",
        "logoUrl": null
      },
      "score": {
        "runs": 24,
        "wickets": 1,
        "legalBalls": 18,
        "overs": "3.0",
        "runRate": 8,
        "battingTeamShortName": "MUM"
      },
      "resultSummary": null
    }
  ]
}
```

## `GET /api/matches/:id`

Returns full metadata, active `MatchCycle`, current batters/bowler, target, complete batting & bowling scorecards for the active cycle's innings, recent deliveries, and `simulatorRunning` flag.

Errors: `404 MATCH_NOT_FOUND`.

## `GET /api/matches/:id/balls?since=<seq>&limit=<n>`

Sequence-based replay endpoint used by polling clients today and WebSocket reconnection in Part 4.

- `since` (default `0`, integer `>= 0`): returns every ball with `seq > since`.
- `limit` (default `200`, integer `1..500`): bounds page size; check `hasMore` to fetch subsequent batches.
- Strictly sorted by `seq ASC`. Returns `balls: []` when no newer deliveries exist.

Response (`200 OK`):

```json
{
  "matchId": "demo",
  "since": 1,
  "lastSeq": 3,
  "hasMore": false,
  "balls": [
    {
      "id": "ball-id",
      "seq": 2,
      "inningsNumber": 1,
      "overNumber": 0,
      "ballNumber": 2,
      "deliveryNumber": 2,
      "batter": { "id": "...", "name": "Rohan Mehta" },
      "bowler": { "id": "...", "name": "Connor Reid" },
      "batRuns": 4,
      "extraRuns": 0,
      "totalRuns": 4,
      "extraType": "NONE",
      "isLegal": true,
      "isWicket": false,
      "createdAt": "2026-12-23T13:45:00.000Z"
    }
  ]
}
```

## `POST /api/matches/:id/simulate`

Protected by `authenticateUser` and `requireAdmin` (fans receive `403 FORBIDDEN`, unauthenticated requests receive `401 UNAUTHORIZED`).

Request body:

```json
{ "action": "step" }
```

Supported actions:

- `step`: generates and commits exactly one valid delivery (or advances innings break / starts next demo cycle).
- `start`: acquires the DB lease lock and starts periodic simulation for the match.
- `stop`: stops the local scheduler and releases the DB lease lock.
