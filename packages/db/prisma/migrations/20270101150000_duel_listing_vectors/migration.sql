-- Quiz duels: match by meaning (IMPLEMENTATION_PLAN.md §10). The model and the size are the ones
-- of passages.embedding. No vector index: the waiting list is short, and an exact scan is fast.

-- AlterTable
ALTER TABLE "duel_listings" ADD COLUMN     "embedding_model" TEXT,
ADD COLUMN     "note_vector" vector(768),
ADD COLUMN     "topic_vector" vector(768);
