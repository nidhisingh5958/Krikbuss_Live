-- CreateEnum
CREATE TYPE "CommentaryStatus" AS ENUM ('PENDING', 'GENERATED', 'FAILED');

-- AlterTable
ALTER TABLE "commentaries" ADD COLUMN     "ball_seq" INTEGER NOT NULL,
ADD COLUMN     "content" TEXT,
ADD COLUMN     "cycle_id" UUID,
ADD COLUMN     "innings_id" UUID NOT NULL,
ADD COLUMN     "last_error" VARCHAR(255),
ADD COLUMN     "match_id" VARCHAR(64) NOT NULL,
ADD COLUMN     "model" VARCHAR(120),
ADD COLUMN     "retry_count" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "status" "CommentaryStatus" NOT NULL DEFAULT 'PENDING',
ADD COLUMN     "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
ALTER COLUMN "text" SET DEFAULT '',
ALTER COLUMN "provider" DROP NOT NULL,
ALTER COLUMN "generated_at" DROP NOT NULL;

-- CreateTable
CREATE TABLE "innings_summaries" (
    "id" UUID NOT NULL,
    "match_id" VARCHAR(64) NOT NULL,
    "cycle_id" UUID,
    "innings_id" UUID NOT NULL,
    "innings_number" INTEGER NOT NULL,
    "content" TEXT,
    "status" "CommentaryStatus" NOT NULL DEFAULT 'PENDING',
    "provider" VARCHAR(60),
    "model" VARCHAR(120),
    "retry_count" INTEGER NOT NULL DEFAULT 0,
    "last_error" VARCHAR(255),
    "generated_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "innings_summaries_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "innings_summaries_innings_id_key" ON "innings_summaries"("innings_id");

-- CreateIndex
CREATE INDEX "innings_summaries_match_id_cycle_id_innings_number_idx" ON "innings_summaries"("match_id", "cycle_id", "innings_number");

-- CreateIndex
CREATE INDEX "innings_summaries_status_updated_at_idx" ON "innings_summaries"("status", "updated_at");

-- CreateIndex
CREATE INDEX "commentaries_match_id_cycle_id_ball_seq_idx" ON "commentaries"("match_id", "cycle_id", "ball_seq");

-- CreateIndex
CREATE INDEX "commentaries_innings_id_ball_seq_idx" ON "commentaries"("innings_id", "ball_seq");

-- CreateIndex
CREATE INDEX "commentaries_status_updated_at_idx" ON "commentaries"("status", "updated_at");

-- AddForeignKey
ALTER TABLE "commentaries" ADD CONSTRAINT "commentaries_match_id_fkey" FOREIGN KEY ("match_id") REFERENCES "matches"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "commentaries" ADD CONSTRAINT "commentaries_cycle_id_fkey" FOREIGN KEY ("cycle_id") REFERENCES "match_cycles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "commentaries" ADD CONSTRAINT "commentaries_innings_id_fkey" FOREIGN KEY ("innings_id") REFERENCES "innings"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "innings_summaries" ADD CONSTRAINT "innings_summaries_match_id_fkey" FOREIGN KEY ("match_id") REFERENCES "matches"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "innings_summaries" ADD CONSTRAINT "innings_summaries_cycle_id_fkey" FOREIGN KEY ("cycle_id") REFERENCES "match_cycles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "innings_summaries" ADD CONSTRAINT "innings_summaries_innings_id_fkey" FOREIGN KEY ("innings_id") REFERENCES "innings"("id") ON DELETE CASCADE ON UPDATE CASCADE;

