-- CreateEnum
CREATE TYPE "PredictionStatus" AS ENUM ('PENDING', 'LOCKED', 'SCORED', 'CANCELLED');

-- DropIndex
DROP INDEX "predictions_match_id_innings_number_over_number_idx";

-- DropIndex
DROP INDEX "predictions_user_id_is_scored_idx";

-- DropIndex
DROP INDEX "predictions_user_id_match_id_innings_number_over_number_key";

-- AlterTable
ALTER TABLE "predictions" ADD COLUMN     "actual_runs" INTEGER,
ADD COLUMN     "cycle_id" UUID NOT NULL,
ADD COLUMN     "innings_id" UUID NOT NULL,
ADD COLUMN     "locked_at" TIMESTAMP(3),
ADD COLUMN     "scored_at" TIMESTAMP(3),
ADD COLUMN     "status" "PredictionStatus" NOT NULL DEFAULT 'PENDING';

-- CreateIndex
CREATE INDEX "predictions_match_id_cycle_id_idx" ON "predictions"("match_id", "cycle_id");

-- CreateIndex
CREATE INDEX "predictions_innings_id_over_number_status_idx" ON "predictions"("innings_id", "over_number", "status");

-- CreateIndex
CREATE INDEX "predictions_user_id_status_created_at_idx" ON "predictions"("user_id", "status", "created_at");

-- CreateIndex
CREATE INDEX "predictions_status_is_scored_idx" ON "predictions"("status", "is_scored");

-- CreateIndex
CREATE INDEX "predictions_created_at_idx" ON "predictions"("created_at");

-- CreateIndex
CREATE UNIQUE INDEX "predictions_user_id_match_id_cycle_id_innings_id_over_numbe_key" ON "predictions"("user_id", "match_id", "cycle_id", "innings_id", "over_number");

-- AddForeignKey
ALTER TABLE "predictions" ADD CONSTRAINT "predictions_cycle_id_fkey" FOREIGN KEY ("cycle_id") REFERENCES "match_cycles"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "predictions" ADD CONSTRAINT "predictions_innings_id_fkey" FOREIGN KEY ("innings_id") REFERENCES "innings"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

