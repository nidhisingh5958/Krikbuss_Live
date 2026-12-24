# Krikbuzz Live — Leaderboard Engine

## Endpoints

- `GET /api/matches/:id/leaderboard?cycleId=<uuid>&period=all&limit=50&offset=0` (defaults to the active cycle for `demo`).
- `GET /api/leaderboard?limit=50&offset=0` (global aggregation across all scored predictions).

## Competition Ranking (`1, 2, 2, 4`)

Ranked strictly by:

1. `totalPoints` DESC
2. `exactPredictions` DESC
3. `totalPredictions` DESC
4. `userId` ASC (deterministic stable tie-breaker)

Accuracy: `(exactPredictions / totalScoredPredictions) * 100` rounded to 2 decimals (`0` when no predictions).

## Caching & Privacy

- Ranked snapshots are cached in Redis (`leaderboard:match:{matchId}:{cycleId}`, `leaderboard:global`) with a 30s TTL and explicitly invalidated after every completed over is scored.
- Cache outages fall back transparently to PostgreSQL.
- Private user fields (`email`, `passwordHash`, `isActive`, `emailVerified`, `lastLoginAt`) are never included in leaderboard responses.
