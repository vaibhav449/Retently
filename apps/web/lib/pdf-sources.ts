import { randomUUID } from "node:crypto";
import { mkdir, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import type { UploadPdfError, UploadPdfResponse } from "@repo/contracts";
import type { Database } from "@repo/db";
import { extractPdfPages, PdfError } from "@repo/ingest";
import { z } from "zod";

/** Bigger files are refused before they are read. A lecture's slides are a few MB. */
export const MAX_PDF_BYTES = 25 * 1024 * 1024;

/**
 * Where uploaded PDFs are kept: FILE_STORAGE_DIR, else `.data/files` in the web app's folder.
 * Only the web app reads or writes it; ingestion reads the text stored in `pdf_pages`.
 */
export function fileStorageDir(): string {
  return path.resolve(
    /* turbopackIgnore: true */ process.env.FILE_STORAGE_DIR ||
      path.join(process.cwd(), ".data", "files"),
  );
}

/** Saves and removes files under one folder, by key. Tests pass their own. */
export interface FileStore {
  put(key: string, bytes: Uint8Array): Promise<void>;
  remove(key: string): Promise<void>;
}

export function localFileStore(root: string = fileStorageDir()): FileStore {
  // The upload folder is data, not code: keep Turbopack from tracing it into the build.
  const base = path.resolve(/* turbopackIgnore: true */ root);
  // A key can never point outside the folder.
  const full = (key: string) => {
    const file = path.resolve(/* turbopackIgnore: true */ base, key);
    if (!file.startsWith(base + path.sep)) throw new Error(`Bad file key ${key}`);
    return file;
  };
  return {
    async put(key, bytes) {
      await mkdir(path.dirname(full(key)), { recursive: true });
      await writeFile(full(key), bytes);
    },
    async remove(key) {
      await rm(full(key), { force: true });
    },
  };
}

export type UploadPdfResult =
  { status: 201; body: UploadPdfResponse } | { status: 400 | 413 | 422; body: UploadPdfError };

const refuse = (
  status: 400 | 413 | 422,
  error: UploadPdfError["error"],
  message: string,
): UploadPdfResult => ({ status, body: { error, message } });

const PDF_STATUS: Record<PdfError["code"], 400 | 413 | 422> = {
  not_a_pdf: 400,
  unreadable: 422,
  too_many_pages: 413,
  no_text: 422,
};

/** The file's name without ".pdf", tidied, as the source's title. */
export function pdfTitle(fileName: string): string {
  const title = fileName
    .replace(/\.pdf$/i, "")
    .replace(/[_]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 200);
  return title || "Untitled PDF";
}

/**
 * Stores a PDF for the user: checks it, extracts each page's text, saves the file, and creates
 * its `pdf` source with one `pdf_pages` row per page. Questions are made later, by the usual
 * "Generate questions" job. A PDF with no text (a scan) is refused, since nothing could be asked.
 */
export async function uploadPdf(
  deps: { db: Database; files: FileStore },
  userId: string,
  file: { name: string; size: number; bytes(): Promise<Uint8Array> },
): Promise<UploadPdfResult> {
  if (file.size === 0) return refuse(400, "no_file", "Choose a PDF to upload.");
  if (file.size > MAX_PDF_BYTES) {
    return refuse(413, "too_large", "This PDF is larger than 25 MB.");
  }
  const bytes = await file.bytes();
  let pages: string[];
  try {
    pages = await extractPdfPages(bytes);
  } catch (error) {
    if (error instanceof PdfError) return refuse(PDF_STATUS[error.code], error.code, error.message);
    throw error;
  }

  const id = randomUUID();
  const fileKey = `pdf/${id}.pdf`;
  const title = pdfTitle(file.name);
  await deps.files.put(fileKey, bytes);
  try {
    await deps.db.source.create({
      data: {
        id,
        ownerId: userId,
        kind: "pdf",
        fileKey,
        title,
        pages: { create: pages.map((text, index) => ({ page: index + 1, text })) },
      },
    });
  } catch (error) {
    await deps.files.remove(fileKey).catch(() => undefined);
    throw error;
  }
  return { status: 201, body: { source_id: id, title, pages: pages.length } };
}

const sourceIdSchema = z.uuid();

/** Owner-only, like notes: someone else's PDF behaves exactly like a missing one. */
function ownedPdf(userId: string, sourceId: string) {
  return sourceIdSchema.safeParse(sourceId).success
    ? { id: sourceId, ownerId: userId, kind: "pdf" as const }
    : null;
}

/** The user's PDFs, newest first, with their page counts. */
export function listPdfSources(db: Database, userId: string) {
  return db.source.findMany({
    where: { ownerId: userId, kind: "pdf" },
    orderBy: [{ createdAt: "desc" }, { id: "asc" }],
    select: { id: true, title: true, createdAt: true, _count: { select: { pages: true } } },
  });
}

/** One PDF with its pages and how many live questions each page has. Null when not the user's. */
export async function getPdfSource(db: Database, userId: string, sourceId: string) {
  const where = ownedPdf(userId, sourceId);
  if (!where) return null;
  const source = await db.source.findFirst({
    where,
    select: {
      id: true,
      title: true,
      createdAt: true,
      pages: { select: { page: true, text: true }, orderBy: { page: "asc" } },
    },
  });
  if (!source) return null;
  const chunks = await db.chunk.findMany({
    where: { sourceId, retiredAt: null },
    select: { pageStart: true, _count: { select: { items: { where: { retiredAt: null } } } } },
  });
  const questions = new Map<number, number>();
  for (const chunk of chunks) {
    if (chunk.pageStart === null) continue;
    questions.set(chunk.pageStart, (questions.get(chunk.pageStart) ?? 0) + chunk._count.items);
  }
  return { ...source, questions };
}

/**
 * What a "Generate questions" job needs for a PDF. Its pages never change after upload, so the
 * job's version is always 0.
 */
export async function getPdfForGeneration(
  db: Database,
  userId: string,
  sourceId: string,
): Promise<{ sourceId: string; version: number } | null> {
  const where = ownedPdf(userId, sourceId);
  if (!where) return null;
  const source = await db.source.findFirst({ where, select: { id: true } });
  return source ? { sourceId: source.id, version: 0 } : null;
}
