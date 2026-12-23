# Krikbuzz Live — Cricket Engine Architecture

The cricket domain engine lives in `apps/api/src/modules/cricket/` and is intentionally decoupled from Express, WebSockets, Redis Pub/Sub, frontend UI, and AI providers.

## Module Structure

- **`cricket.types.ts`**: Strict domain types (`DeliveryInput`, `InningsState`, `AppliedDeliveryResult`, `BallRecordForCalc`, `MatchResultEvaluation`, `BallCreatedEvent`).
- **`cricket.rules.ts`**: Pure rules for legal vs illegal extras, bowler wicket credit, strike rotation, dismissal formatting, overs formatting from integer legal balls, run-rate math, and delivery validation.
- **`cricket.scoring.ts`**: Pure `applyDelivery(state, input, nextBatterId)` transition function that advances score, wickets, legal balls, crease state, over completion, and innings termination.
- **`cricket.calculations.ts`**: Pure `computeInningsScorecard(...)` and `evaluateMatchResult(...)` deriving batters, bowlers, maidens, extras breakdown, fall of wickets, CRR, target, and RRR directly from authoritative `Ball` records.
- **`cricket.engine.ts`**: Module façade plus player selection helpers (`selectOpeningBatters`, `selectNextBatter`, `selectNextBowler`).
- **`cricket.repository.ts`**: Atomic Prisma `$transaction` persistence with row-level `FOR UPDATE` locking on `matches` for concurrency-safe `last_ball_seq` allocation, innings transition, and match-cycle rotation.
- **`cricket.events.ts`**: Internal typed `cricketEventBus` emitting `ball.created` strictly **after** PostgreSQL commits.
- **`cricket.service.ts`**: High-level service combining persistence, event emission, and API DTO assembly.

## Atomic Sequence Allocation & Persistence Integrity

Every ball in a match receives a strictly increasing integer `seq` (`1, 2, 3, ...`) stored on `balls.seq` with a `UNIQUE (match_id, seq)` constraint:

1. Inside `prisma.$transaction`, `SELECT id, active_cycle_number, last_ball_seq FROM matches WHERE id = $1 FOR UPDATE` locks the match row.
2. `nextSeq = match.last_ball_seq + 1` — never `MAX(seq) + 1` outside a lock.
3. Ball insertion, innings rollup updates, match status updates, and `matches.last_ball_seq` commit atomically.
4. Any error rolls back the entire transaction — zero partial state is ever persisted.
5. `seq` **never resets** between innings or between demo match cycles.

## Subscribing to `ball.created` (Part 4 Integration Point)

```ts
import { cricketEventBus } from './modules/cricket/cricket.events.js';

const unsubscribe = cricketEventBus.onBallCreated((event) => {
  // event.type === 'ball.created'
  // event.matchId, event.cycleId, event.seq, event.ball, event.scorecard
  // Part 4 publishes this payload to Redis Pub/Sub and WebSocket gateway rooms.
});
```

Listener errors are caught and logged without affecting or rolling back the persisted delivery in PostgreSQL.
