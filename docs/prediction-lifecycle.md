# Krikbuzz Live — Prediction Lifecycle & Concurrency

## States

`PENDING` → `LOCKED` → `SCORED` (or `CANCELLED` for unstarted overs when an innings finishes early).

## Transactional Locking & Race Prevention

Both `submitPredictionTransaction` and `recordBallTransaction` lock the parent `matches` row with `SELECT ... FOR UPDATE`.

- A prediction submitted concurrently with ball #1 of an over is strictly serialized: either accepted before ball #1 commits (then atomically locked by ball #1), or rejected with `409 OVER_ALREADY_STARTED` after ball #1 commits.
- **Illegal first deliveries count:** if ball #1 of an over is a `WIDE` or `NO_BALL`, `deliveryNumber === 1` still fires `lockPredictionsForOverTx` immediately.

## Idempotent Over Scoring

`scoreCompletedOverTx` only selects rows where `status IN ('PENDING', 'LOCKED')` and updates conditionally with `updateMany({ where: { id, status: { in: ['PENDING', 'LOCKED'] } } })`. Re-invoking scoring for an already completed over scores **0** rows and never double-awards points.
