-- Quiz duels, stage 3: the waiting list (IMPLEMENTATION_PLAN.md §10). No vector columns yet: the
-- embedding model is not agreed (D-G5).

-- CreateTable
CREATE TABLE "duel_listings" (
    "duel_id" UUID NOT NULL,
    "user_id" TEXT NOT NULL,
    "topic_key" TEXT NOT NULL,
    "listed_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "duel_listings_pkey" PRIMARY KEY ("duel_id")
);

-- CreateIndex
CREATE INDEX "duel_listings_user_id_idx" ON "duel_listings"("user_id");

-- CreateIndex
CREATE INDEX "duel_listings_listed_at_idx" ON "duel_listings"("listed_at");

-- AddForeignKey
ALTER TABLE "duel_listings" ADD CONSTRAINT "duel_listings_duel_id_fkey" FOREIGN KEY ("duel_id") REFERENCES "duels"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "duel_listings" ADD CONSTRAINT "duel_listings_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

