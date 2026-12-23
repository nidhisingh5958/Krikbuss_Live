-- CreateEnum
CREATE TYPE "MatchCycleStatus" AS ENUM ('SCHEDULED', 'LIVE', 'INNINGS_BREAK', 'COMPLETED', 'ABANDONED');

-- AlterEnum
ALTER TYPE "ExtraType" ADD VALUE 'PENALTY';

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "MatchStatus" ADD VALUE 'SCHEDULED';
ALTER TYPE "MatchStatus" ADD VALUE 'INNINGS_BREAK';

-- AlterEnum
ALTER TYPE "WicketType" ADD VALUE 'RETIRED_OUT';

-- DropIndex
DROP INDEX "innings_match_id_idx";

-- DropIndex
DROP INDEX "innings_match_id_innings_number_key";

-- AlterTable
ALTER TABLE "balls" ADD COLUMN     "bat_runs" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "cycle_id" UUID,
ADD COLUMN     "delivery_number" INTEGER NOT NULL DEFAULT 1,
ADD COLUMN     "dismissed_player_id" UUID,
ADD COLUMN     "extra_runs" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "fielder_id" UUID,
ADD COLUMN     "non_striker_id" UUID,
ADD COLUMN     "total_runs" INTEGER NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "innings" ADD COLUMN     "current_bowler_id" UUID,
ADD COLUMN     "cycle_id" UUID,
ADD COLUMN     "last_bowler_id" UUID,
ADD COLUMN     "non_striker_id" UUID,
ADD COLUMN     "striker_id" UUID;

-- AlterTable
ALTER TABLE "matches" ADD COLUMN     "active_cycle_number" INTEGER NOT NULL DEFAULT 1,
ADD COLUMN     "last_ball_seq" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "max_overs" INTEGER NOT NULL DEFAULT 20,
ADD COLUMN     "result_summary" VARCHAR(255);

-- AlterTable
ALTER TABLE "players" ADD COLUMN     "batting_order" INTEGER NOT NULL DEFAULT 11,
ADD COLUMN     "batting_rating" INTEGER NOT NULL DEFAULT 70,
ADD COLUMN     "bowling_rating" INTEGER NOT NULL DEFAULT 70;

-- CreateTable
CREATE TABLE "match_cycles" (
    "id" UUID NOT NULL,
    "match_id" VARCHAR(64) NOT NULL,
    "cycle_number" INTEGER NOT NULL,
    "status" "MatchCycleStatus" NOT NULL DEFAULT 'LIVE',
    "current_innings" INTEGER NOT NULL DEFAULT 1,
    "winner_team_id" UUID,
    "result_summary" VARCHAR(255),
    "started_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "ended_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "match_cycles_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "simulator_locks" (
    "match_id" VARCHAR(64) NOT NULL,
    "owner_id" VARCHAR(128) NOT NULL,
    "lease_expires_at" TIMESTAMP(3) NOT NULL,
    "heartbeat_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "simulator_locks_pkey" PRIMARY KEY ("match_id")
);

-- CreateIndex
CREATE INDEX "match_cycles_match_id_status_idx" ON "match_cycles"("match_id", "status");

-- CreateIndex
CREATE UNIQUE INDEX "match_cycles_match_id_cycle_number_key" ON "match_cycles"("match_id", "cycle_number");

-- CreateIndex
CREATE INDEX "balls_cycle_id_seq_idx" ON "balls"("cycle_id", "seq");

-- CreateIndex
CREATE INDEX "innings_match_id_innings_number_idx" ON "innings"("match_id", "innings_number");

-- CreateIndex
CREATE INDEX "innings_cycle_id_idx" ON "innings"("cycle_id");

-- CreateIndex
CREATE UNIQUE INDEX "innings_cycle_id_innings_number_key" ON "innings"("cycle_id", "innings_number");

-- AddForeignKey
ALTER TABLE "match_cycles" ADD CONSTRAINT "match_cycles_match_id_fkey" FOREIGN KEY ("match_id") REFERENCES "matches"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "innings" ADD CONSTRAINT "innings_cycle_id_fkey" FOREIGN KEY ("cycle_id") REFERENCES "match_cycles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "balls" ADD CONSTRAINT "balls_cycle_id_fkey" FOREIGN KEY ("cycle_id") REFERENCES "match_cycles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "balls" ADD CONSTRAINT "balls_non_striker_id_fkey" FOREIGN KEY ("non_striker_id") REFERENCES "players"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "balls" ADD CONSTRAINT "balls_dismissed_player_id_fkey" FOREIGN KEY ("dismissed_player_id") REFERENCES "players"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "balls" ADD CONSTRAINT "balls_fielder_id_fkey" FOREIGN KEY ("fielder_id") REFERENCES "players"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "simulator_locks" ADD CONSTRAINT "simulator_locks_match_id_fkey" FOREIGN KEY ("match_id") REFERENCES "matches"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Backfill existing matches into cycle 1 without losing any data
INSERT INTO "match_cycles" ("id", "match_id", "cycle_number", "status", "current_innings", "started_at", "updated_at")
SELECT
  gen_random_uuid(),
  m."id",
  1,
  CASE m."status"::text
    WHEN 'LIVE' THEN 'LIVE'::"MatchCycleStatus"
    WHEN 'COMPLETED' THEN 'COMPLETED'::"MatchCycleStatus"
    WHEN 'ABANDONED' THEN 'ABANDONED'::"MatchCycleStatus"
    ELSE 'SCHEDULED'::"MatchCycleStatus"
  END,
  m."current_innings",
  COALESCE(m."started_at", m."created_at"),
  NOW()
FROM "matches" m
WHERE NOT EXISTS (
  SELECT 1 FROM "match_cycles" mc WHERE mc."match_id" = m."id" AND mc."cycle_number" = 1
);

UPDATE "innings" i
SET "cycle_id" = mc."id"
FROM "match_cycles" mc
WHERE mc."match_id" = i."match_id"
  AND mc."cycle_number" = 1
  AND i."cycle_id" IS NULL;

UPDATE "balls" b
SET
  "cycle_id" = mc."id",
  "delivery_number" = b."ball_number",
  "bat_runs" = b."runs",
  "extra_runs" = b."extras",
  "total_runs" = b."runs" + b."extras"
FROM "match_cycles" mc
WHERE mc."match_id" = b."match_id"
  AND mc."cycle_number" = 1
  AND b."cycle_id" IS NULL;

UPDATE "matches" m
SET "last_ball_seq" = COALESCE((SELECT MAX(b."seq") FROM "balls" b WHERE b."match_id" = m."id"), 0);

