-- CreateTable
CREATE TABLE "passage_checks" (
    "id" UUID NOT NULL,
    "source_id" UUID NOT NULL,
    "content_hash" TEXT NOT NULL,
    "prompt_version" TEXT NOT NULL,
    "model" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "passage_checks_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "note_findings" (
    "id" UUID NOT NULL,
    "check_id" UUID NOT NULL,
    "quote" TEXT NOT NULL,
    "problem" TEXT NOT NULL,
    "correction" TEXT NOT NULL,
    "dismissed_at" TIMESTAMP(3),

    CONSTRAINT "note_findings_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "passage_checks_source_id_content_hash_prompt_version_key" ON "passage_checks"("source_id", "content_hash", "prompt_version");

-- CreateIndex
CREATE INDEX "note_findings_check_id_idx" ON "note_findings"("check_id");

-- AddForeignKey
ALTER TABLE "passage_checks" ADD CONSTRAINT "passage_checks_source_id_fkey" FOREIGN KEY ("source_id") REFERENCES "sources"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "note_findings" ADD CONSTRAINT "note_findings_check_id_fkey" FOREIGN KEY ("check_id") REFERENCES "passage_checks"("id") ON DELETE CASCADE ON UPDATE CASCADE;
