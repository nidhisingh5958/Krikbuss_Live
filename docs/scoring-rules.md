# Krikbuzz Live — Scoring Rules

All cricket scoring logic is implemented in pure TypeScript under `apps/api/src/modules/cricket/`.

## Legal vs Illegal Deliveries

| Extra Type | Legal Ball? | Counts Toward Over? | Counts as Ball Faced? | Bowler Concedes       |
| ---------- | ----------- | ------------------- | --------------------- | --------------------- |
| `NONE`     | Yes         | Yes                 | Yes                   | `batRuns`             |
| `WIDE`     | No          | No                  | No                    | `extraRuns`           |
| `NO_BALL`  | No          | No                  | Yes                   | `batRuns + extraRuns` |
| `BYE`      | Yes         | Yes                 | Yes                   | `0`                   |
| `LEG_BYE`  | Yes         | Yes                 | Yes                   | `0`                   |
| `PENALTY`  | Yes         | Yes                 | Yes                   | `0`                   |

An over completes strictly after **6 legal deliveries**, never 6 attempted deliveries.

## Overs Calculation

Overs are always derived from integer `legalBalls`:

```ts
formatOvers(legalBalls) = `${Math.floor(legalBalls / 6)}.${legalBalls % 6}`;
```

Examples: `10 → 1.4`, `12 → 2.0`, `17 → 2.5`. Floating-point `+= 0.1` arithmetic is never used.

## Runs & Extras

- Batter runs increase **only** by `batRuns` (including runs hit off the bat on a `NO_BALL`).
- `WIDE`, `BYE`, `LEG_BYE`, and `PENALTY` never credit batter runs.
- `totalRuns = batRuns + extraRuns` for every delivery, ensuring team total always equals batter runs + extras.

## Wickets

- **Credited to bowler:** `BOWLED`, `CAUGHT`, `LBW`, `STUMPED`, `HIT_WICKET`.
- **Not credited to bowler:** `RUN_OUT`, `RETIRED_HURT`, `RETIRED_OUT`, `OBSTRUCTING_FIELD`.
- On a `NO_BALL`, only `RUN_OUT`, `OBSTRUCTING_FIELD`, and `RETIRED_OUT` are permitted.
- The engine rejects dismissing an already-dismissed player or reusing a dismissed player at the crease.

## Strike Rotation

1. Boundaries (`batRuns === 4` or `6`) never swap strike.
2. Odd completed runs (`batRuns` on `NONE`/`NO_BALL`, `extraRuns` on `BYE`/`LEG_BYE`, `max(0, extraRuns - 1)` on `WIDE`) swap strike.
3. On a wicket, batters swap ends only if `RUN_OUT` with `crossedOnRunOut === true`; the incoming batter fills the vacated end.
4. When ball 6 completes the over, strike swaps for the next over (even if a wicket fell on ball 6).

## Innings & Match Lifecycle

1. **Innings 1** ends on `ALL_OUT` (`wickets === players - 1`) or `OVERS_COMPLETED` (`legalBalls === maxOvers * 6`), transitioning match status to `INNINGS_BREAK`.
2. **Innings 2** sets `target = firstInningsRuns + 1` and ends immediately on `TARGET_REACHED`, `ALL_OUT`, or `OVERS_COMPLETED`.
3. **Result evaluation:**
   - Batting second wins if `secondInningsRuns > firstInningsRuns` (margin in wickets remaining).
   - Batting first wins if `firstInningsRuns > secondInningsRuns` (margin in runs).
   - Tied if `firstInningsRuns === secondInningsRuns` (`winnerTeamId = null`).
4. Deliveries are rejected (`409 MATCH_ALREADY_COMPLETED`) after a match finishes unless the infinite `demo` match rolls into a new cycle.

## Run Rates & Figures

- **CRR:** `round2((totalRuns * 6) / legalBalls)` (`0` when `legalBalls === 0`).
- **RRR:** `round2((remainingRuns * 6) / remainingLegalBalls)` (`0` when target met or 0 balls left).
- **Maiden:** Completed 6-legal-ball over with `0` runs conceded by the bowler.
- **Strike rate:** `round2((runs * 100) / ballsFaced)`.
- **Economy:** `round2((runsConceded * 6) / legalBalls)`.
