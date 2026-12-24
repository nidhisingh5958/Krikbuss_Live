# Krikbuzz Live — Predictions System

Fans predict the total team runs scored in an upcoming over across three buckets:

| Bucket | Total Team Runs | Index |
| ------ | --------------- | ----- |
| `0-5`  | `0..5`          | `0`   |
| `6-10` | `6..10`         | `1`   |
| `11+`  | `>= 11`         | `2`   |

## API Endpoints

- `POST /api/matches/:id/predictions` (Auth required, rate limited `20 / min / IP`): submit `{ innings, over, bucket }`. User ID comes strictly from JWT/cookie auth. Returns `201`, `400`, `401`, `404`, or `409` (`OVER_ALREADY_STARTED` / `PREDICTION_ALREADY_EXISTS`).
- `GET /api/matches/:id/predictions/me` (Auth required): paginated history of the authenticated user's predictions (`cycleId`, `innings`, `status`, `limit`, `offset`).
- `GET /api/matches/:id/predictions/status` (Optional auth): returns active cycle, current over, `nextEligibleOver`, `isWindowOpen`, `reasonClosed`, `hasPredicted`, `existingPrediction`, `latestScoredPrediction`, and `availableBuckets`.
- `GET /api/matches/:id/predictions` (Auth required): strictly scoped to the requesting user's predictions (never exposes another fan's private predictions).

## Indexing & Uniqueness

Database-enforced unique constraint:

```text
UNIQUE (user_id, match_id, cycle_id, innings_id, over_number)
```

Note: `Prediction.over_number` is **1-indexed** (`Over 1` maps to `Ball.overNumber = 0`).
