# Krikbuzz Live — Live Demo Simulator

The simulator (`apps/api/src/modules/simulator/`) powers the always-live `demo` match (`Mumbai Strikers vs Sydney Comets — Demo T20`, permanent match ID `demo`).

## Configuration

| Environment Variable    | Default                    | Constraints                                        | Purpose                                                         |
| ----------------------- | -------------------------- | -------------------------------------------------- | --------------------------------------------------------------- |
| `SIMULATOR_ENABLED`     | `true` (`false` in `test`) | boolean                                            | Auto-start `demo` simulator on API startup                      |
| `SIMULATOR_INTERVAL_MS` | `2500`                     | `250`–`3000`                                       | Milliseconds between deliveries (guarantees `>= 1` ball per 3s) |
| `SIMULATOR_PROFILE`     | `balanced`                 | `balanced` \| `high_scoring` \| `bowling_friendly` | Modulates boundary, dot, and wicket probabilities               |

## Probability Model (`simulator.generator.ts`)

Each simulated delivery is generated from a weighted outcome model influenced by:

- Batter `battingRating` vs bowler `bowlingRating`
- Match stage (powerplay, middle overs, death overs)
- Wickets remaining (more conservative when tail is exposed)
- Required run rate during chases (raises scoring risk & wicket variance)
- Configurable `SIMULATOR_PROFILE`

A deterministic seedable PRNG (`createSeededRng(seed)`) is provided so tests can reproduce exact delivery sequences.

## Match Cycles (Infinite Demo Without Deleting History)

Rather than wiping `balls` or resetting the database when `demo` completes:

1. A new `MatchCycle` row (`cycleNumber = previous + 1`) is created.
2. Opening batters and bowler are initialized for the new cycle's Innings 1 (alternating which team bats first).
3. `matches.active_cycle_number` advances while `matches.id` stays `"demo"`.
4. `matches.last_ball_seq` continues monotonically across cycles so sequence replay (`?since=<seq>`) never breaks or collides.
5. Historical cycles, innings, and balls remain permanently stored in PostgreSQL.

## Single-Instance Safety & Restart Behavior

- A PostgreSQL lease lock table (`simulator_locks`) guarantees **only one simulator process** drives `demo` across multiple API replicas.
- On startup, the API reads persisted `Match`, `MatchCycle`, `Innings`, `strikerId`, `nonStrikerId`, `currentBowlerId`, and `lastBowlerId` and resumes from the exact last persisted delivery.
- Leases expire automatically after 15s if a process crashes, and are renewed on every tick.
- Graceful shutdown (`SIGINT` / `SIGTERM`) stops timers and releases the DB lock cleanly.
