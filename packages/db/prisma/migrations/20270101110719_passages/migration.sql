-- AlterTable
ALTER TABLE "sources" ADD COLUMN     "indexed_as" TEXT;

-- CreateTable
CREATE TABLE "passages" (
    "id" UUID NOT NULL,
    "source_id" UUID NOT NULL,
    "page" INTEGER,
    "heading" TEXT,
    "text" TEXT NOT NULL,
    "content_hash" TEXT NOT NULL,
    "words" tsvector,
    "embedding" vector(768),
    "embedding_model" TEXT,

    CONSTRAINT "passages_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "passages_source_id_content_hash_key" ON "passages"("source_id", "content_hash");

-- AddForeignKey
ALTER TABLE "passages" ADD CONSTRAINT "passages_source_id_fkey" FOREIGN KEY ("source_id") REFERENCES "sources"("id") ON DELETE CASCADE ON UPDATE CASCADE;
