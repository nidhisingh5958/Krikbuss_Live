# Krikbuzz Live — Prediction Scoring Rules

| Result    | Condition                                 | Points |
| --------- | ----------------------------------------- | -----: |
| Exact     | `abs(predictedIndex - actualIndex) === 0` | **10** |
| Adjacent  | `abs(predictedIndex - actualIndex) === 1` |  **3** |
| Incorrect | `abs(predictedIndex - actualIndex) >= 2`  |  **0** |

## Over Total Calculation

The over total is summed directly from persisted `Ball.totalRuns` rows for `(inningsId, overNumber)` — including **bat runs and all extras** (wides, no-balls, byes, leg-byes, penalties).

Boundary values: `0..5 -> 0-5`, `6..10 -> 6-10`, `11+ -> 11+`.

Scoring runs strictly on the backend inside PostgreSQL transactions. Clients can never submit points or actual run totals.
