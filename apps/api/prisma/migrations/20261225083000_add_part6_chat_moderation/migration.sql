-- AlterEnum
ALTER TYPE "ModerationStatus" ADD VALUE 'DELETED';

-- DropIndex
DROP INDEX "chat_messages_moderation_status_idx";

-- DropIndex
DROP INDEX "chat_messages_user_id_idx";

-- AlterTable
ALTER TABLE "chat_messages" ADD COLUMN     "cycle_id" UUID,
ADD COLUMN     "deleted_at" TIMESTAMP(3),
ADD COLUMN     "deleted_by_user_id" UUID,
ADD COLUMN     "edited_at" TIMESTAMP(3),
ADD COLUMN     "moderated_at" TIMESTAMP(3),
ADD COLUMN     "moderation_category" VARCHAR(80),
ADD COLUMN     "moderation_confidence" DOUBLE PRECISION,
ADD COLUMN     "moderation_provider" VARCHAR(60),
ADD COLUMN     "moderation_reason" VARCHAR(255),
ADD COLUMN     "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;

-- CreateIndex
CREATE INDEX "chat_messages_match_id_cycle_id_created_at_idx" ON "chat_messages"("match_id", "cycle_id", "created_at");

-- CreateIndex
CREATE INDEX "chat_messages_match_id_moderation_status_created_at_idx" ON "chat_messages"("match_id", "moderation_status", "created_at");

-- CreateIndex
CREATE INDEX "chat_messages_user_id_created_at_idx" ON "chat_messages"("user_id", "created_at");

-- CreateIndex
CREATE INDEX "chat_messages_moderation_status_created_at_idx" ON "chat_messages"("moderation_status", "created_at");

-- AddForeignKey
ALTER TABLE "chat_messages" ADD CONSTRAINT "chat_messages_cycle_id_fkey" FOREIGN KEY ("cycle_id") REFERENCES "match_cycles"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

