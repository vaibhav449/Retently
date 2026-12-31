-- CreateTable
CREATE TABLE "explanations" (
    "id" UUID NOT NULL,
    "user_id" TEXT NOT NULL,
    "item_id" UUID NOT NULL,
    "chosen_option_id" UUID NOT NULL,
    "prompt_version" TEXT NOT NULL,
    "model" TEXT NOT NULL,
    "supported" BOOLEAN NOT NULL,
    "explanation" TEXT NOT NULL,
    "quote" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "explanations_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "explanations_item_id_idx" ON "explanations"("item_id");

-- CreateIndex
CREATE UNIQUE INDEX "explanations_user_id_item_id_chosen_option_id_prompt_versio_key" ON "explanations"("user_id", "item_id", "chosen_option_id", "prompt_version");

-- AddForeignKey
ALTER TABLE "explanations" ADD CONSTRAINT "explanations_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "explanations" ADD CONSTRAINT "explanations_item_id_fkey" FOREIGN KEY ("item_id") REFERENCES "items"("id") ON DELETE CASCADE ON UPDATE CASCADE;
