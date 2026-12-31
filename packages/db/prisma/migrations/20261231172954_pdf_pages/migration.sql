-- CreateTable
CREATE TABLE "pdf_pages" (
    "source_id" UUID NOT NULL,
    "page" INTEGER NOT NULL,
    "text" TEXT NOT NULL,

    CONSTRAINT "pdf_pages_pkey" PRIMARY KEY ("source_id","page")
);

-- AddForeignKey
ALTER TABLE "pdf_pages" ADD CONSTRAINT "pdf_pages_source_id_fkey" FOREIGN KEY ("source_id") REFERENCES "sources"("id") ON DELETE CASCADE ON UPDATE CASCADE;
