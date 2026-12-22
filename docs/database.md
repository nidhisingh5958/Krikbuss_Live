# Krikbuzz Live — Database Documentation

PostgreSQL 16 is the persistent source of truth for Krikbuzz Live, accessed exclusively through Prisma ORM (`apps/api/prisma/schema.prisma`).

## Entity-Relationship Overview

```mermaid
erDiagram
  User ||--o{ Prediction : submits
  User ||--o{ ChatMessage : posts
  Team ||--o{ Player : employs
  Team ||--o{ Match : "teamA / teamB"
  Team ||--o{ Innings : "batting / bowling"
  Match ||--o{ Innings : contains
  Match ||--o{ Ball : records
  Match ||--o{ Prediction : receives
  Match ||--o{ ChatMessage : hosts
  Innings ||--o{ Ball : groups
  Player ||--o{ Ball : "batter / bowler"
  Ball ||--o| Commentary : "active AI commentary"
```

## Enums

- **`UserRole`**: `FAN`, `ADMIN`
- **`PlayerRole`**: `BATTER`, `BOWLER`, `ALL_ROUNDER`, `WICKET_KEEPER`
- **`MatchType`**: `T20`, `ODI`, `TEST`
- **`MatchStatus`**: `UPCOMING`, `LIVE`, `COMPLETED`, `ABANDONED`
- **`InningsStatus`**: `NOT_STARTED`, `IN_PROGRESS`, `COMPLETED`
- **`ExtraType`**: `NONE`, `WIDE`, `NO_BALL`, `BYE`, `LEG_BYE`
- **`WicketType`**: `BOWLED`, `CAUGHT`, `LBW`, `RUN_OUT`, `STUMPED`, `HIT_WICKET`, `RETIRED_HURT`, `OBSTRUCTING_FIELD`
- **`PredictionBucket`**: `ZERO_TO_FIVE`, `SIX_TO_TEN`, `ELEVEN_PLUS`
- **`ModerationStatus`**: `PENDING`, `APPROVED`, `REJECTED`

## Models & Key Constraints

| Table           | Primary Key                             | Key Unique Constraints                             | Notable Indexes                                                   | Delete Behavior                                                                    |
| --------------- | --------------------------------------- | -------------------------------------------------- | ----------------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| `users`         | `id` (UUID)                             | `email`                                            | `role`, `is_active`                                               | Referenced with `RESTRICT` by `predictions` and `chat_messages` to protect history |
| `teams`         | `id` (UUID)                             | `short_name`                                       | —                                                                 | Referenced with `RESTRICT` by `players`, `matches`, `innings`                      |
| `players`       | `id` (UUID)                             | `(team_id, name)`                                  | `team_id`, `role`                                                 | Referenced with `RESTRICT` by `balls`                                              |
| `matches`       | `id` (`VARCHAR(64)`, supports `"demo"`) | `id`                                               | `status`, `match_type`, `team_a_id`, `team_b_id`                  | Cascades to `innings`, `balls`, `chat_messages`; `RESTRICT` on `predictions`       |
| `innings`       | `id` (UUID)                             | `(match_id, innings_number)`                       | `match_id`                                                        | Cascades to `balls`                                                                |
| `balls`         | `id` (UUID)                             | `(match_id, seq)`                                  | `(match_id, seq)`, `(innings_id, seq)`, `batter_id`, `bowler_id`  | Cascades to `commentaries`                                                         |
| `predictions`   | `id` (UUID)                             | `(user_id, match_id, innings_number, over_number)` | `(match_id, innings_number, over_number)`, `(user_id, is_scored)` | `RESTRICT` on `user` and `match`                                                   |
| `chat_messages` | `id` (UUID)                             | —                                                  | `(match_id, created_at)`, `user_id`, `moderation_status`          | `RESTRICT` on `user`; `CASCADE` on `match`                                         |
| `commentaries`  | `id` (UUID)                             | `ball_id` (max one active commentary per ball)     | —                                                                 | `CASCADE` on `ball`                                                                |

### Why `Match.id` is a `VARCHAR(64)` instead of UUID

The platform reserves the deterministic ID `demo` for the demo match so deep links, simulators, and client demos can address `/matches/demo` directly without synthetic UUID lookups.

### Why `User` deletion uses `RESTRICT`

Hard-deleting a user who has submitted predictions or chat messages would corrupt historical leaderboard and audit data. Disable accounts using `isActive = false` instead.

### Source of Truth for Scoring

`Innings` stores summary totals (`totalRuns`, `totalWickets`, `legalBalls`, `extras`) maintained by the future scoring engine (Part 3). `Ball` records remain the immutable, authoritative delivery history.

## Migrations

Use Prisma migrations rather than `prisma db push` in staging and production:

```bash
# Validate schema syntax & relations
pnpm --filter @krikbuzz/api db:validate

# Create and apply a migration during development
pnpm --filter @krikbuzz/api db:migrate

# Apply committed migrations in CI / staging / production (non-destructive)
pnpm --filter @krikbuzz/api db:migrate:deploy

# Regenerate Prisma Client
pnpm --filter @krikbuzz/api db:generate
```

## Seeding

```bash
# Idempotent seed: 2 teams (MUM, SYD), 16 players, match id="demo" (LIVE, T20), innings 1 (no balls), plus admin if configured
pnpm db:seed

# Standalone admin provisioning script
pnpm db:seed:admin
```

Re-running `pnpm db:seed` never duplicates teams, players, or matches and never overwrites existing match data or an existing admin's password.
