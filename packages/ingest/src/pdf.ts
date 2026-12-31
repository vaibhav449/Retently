import { extractText, getDocumentProxy } from "unpdf";
import { type ChunkDraft, type ChunkingOptions, DEFAULT_CHUNKING } from "./chunker";
import { contentHash } from "./hash";

/** Larger PDFs are refused at upload: a 300-page book is not one study source. */
export const MAX_PDF_PAGES = 300;

export type PdfErrorCode = "not_a_pdf" | "unreadable" | "too_many_pages" | "no_text";

export class PdfError extends Error {
  constructor(
    readonly code: PdfErrorCode,
    message: string,
  ) {
    super(message);
    this.name = "PdfError";
  }
}

/** A PDF starts with "%PDF-" (a few bytes of junk before it are allowed by readers). */
export function isPdf(bytes: Uint8Array): boolean {
  const head = new TextDecoder("latin1").decode(bytes.subarray(0, 1024));
  return head.includes("%PDF-");
}

const countWords = (text: string) => text.split(/\s+/).filter(Boolean).length;

/** A page's first line reads as a slide title: short, not ending a sentence or a word. */
function isTitle(line: string): boolean {
  return countWords(line) <= 8 && !/[.!?:;,-]$/.test(line);
}

/**
 * One page's extracted text, with the PDF's line wrapping undone: lines rejoin into paragraphs
 * (a blank line still ends one), and a short first line that reads as a title stays on its own.
 * A line ending in a hyphen joins the next without a space, keeping the hyphen, so no word is
 * ever changed. Paragraphs are separated by a blank line.
 */
export function pageText(raw: string): string {
  const lines = raw.replace(/\r\n?/g, "\n").split("\n");
  const paragraphs: string[] = [];
  let current = "";
  const flush = () => {
    const text = current.replace(/\s+/g, " ").trim();
    if (text) paragraphs.push(text);
    current = "";
  };
  lines.forEach((line, index) => {
    const text = line.trim();
    if (!text) {
      flush();
      return;
    }
    const firstLine = paragraphs.length === 0 && current === "";
    if (firstLine && index < lines.length - 1 && isTitle(text)) {
      paragraphs.push(text.replace(/\s+/g, " "));
      return;
    }
    current = !current ? text : current.endsWith("-") ? current + text : `${current} ${text}`;
  });
  flush();
  return paragraphs.join("\n\n");
}

/**
 * The text of every page, in order (index 0 is page 1). Throws PdfError when the bytes are not a
 * PDF, cannot be read, have too many pages, or hold no text at all: a scanned or handwritten PDF
 * is pictures of pages, which this does not read.
 */
export async function extractPdfPages(bytes: Uint8Array): Promise<string[]> {
  if (!isPdf(bytes)) throw new PdfError("not_a_pdf", "This file is not a PDF.");
  let raw: string[];
  try {
    // pdf.js may take over the buffer it is given: hand it a copy, the caller keeps the original.
    const pdf = await getDocumentProxy(new Uint8Array(bytes));
    if (pdf.numPages > MAX_PDF_PAGES) {
      throw new PdfError(
        "too_many_pages",
        `This PDF has ${pdf.numPages} pages; the limit is ${MAX_PDF_PAGES}.`,
      );
    }
    ({ text: raw } = await extractText(pdf, { mergePages: false }));
  } catch (error) {
    if (error instanceof PdfError) throw error;
    throw new PdfError("unreadable", "This PDF could not be read. It may be damaged or locked.");
  }
  const pages = raw.map(pageText);
  if (pages.every((page) => countWords(page) === 0)) {
    throw new PdfError(
      "no_text",
      "This PDF has no text to read. Scanned or handwritten PDFs aren’t supported yet.",
    );
  }
  return pages;
}

/** A chunk of a PDF: never crosses a page, so its citation names exactly one page. */
export interface PdfChunkDraft extends ChunkDraft {
  pageStart: number;
  pageEnd: number;
}

/** Splits one paragraph longer than `maxWords` at sentence ends, about `targetWords` a piece. */
function splitLong(paragraph: string, options: ChunkingOptions): string[] {
  if (countWords(paragraph) <= options.maxWords) return [paragraph];
  const sentences = paragraph.match(/[^.!?]+[.!?]+(?:\s+|$)|[^.!?]+$/g) ?? [paragraph];
  const pieces: string[] = [];
  let piece = "";
  for (const sentence of sentences) {
    piece += sentence;
    if (countWords(piece) >= options.targetWords) {
      pieces.push(piece.trim());
      piece = "";
    }
  }
  if (piece.trim()) pieces.push(piece.trim());
  return pieces;
}

/**
 * Splits a PDF's pages into chunks: each page on its own (so a citation names one page), its
 * paragraphs grouped up to about `targetWords`. A page's title line becomes the chunk's heading.
 * Chunks too short for a fair question are dropped (a title slide), and a passage that appears
 * twice (a repeated agenda slide) is kept once, at its first page. Same pages, same chunks.
 */
export function chunkPdfPages(
  pages: readonly { page: number; text: string }[],
  sourceTitle: string,
  options: ChunkingOptions = DEFAULT_CHUNKING,
): PdfChunkDraft[] {
  const chunks: PdfChunkDraft[] = [];
  const seen = new Set<string>();

  for (const { page, text } of pages) {
    let paragraphs = text.split(/\n{2,}/).filter((p) => p.trim());
    const [first] = paragraphs;
    const title = first && paragraphs.length > 1 && isTitle(first) ? first : null;
    if (title) paragraphs = paragraphs.slice(1);
    const heading = title ? `${sourceTitle} › ${title}` : sourceTitle;

    let group: string[] = [];
    let words = 0;
    const flush = () => {
      if (group.length > 0 && words >= options.minWords) {
        const body = group.join("\n\n");
        const hash = contentHash(body);
        if (!seen.has(hash)) {
          seen.add(hash);
          chunks.push({
            heading,
            text: body,
            contentHash: hash,
            words,
            pageStart: page,
            pageEnd: page,
          });
        }
      }
      group = [];
      words = 0;
    };
    for (const paragraph of paragraphs.flatMap((p) => splitLong(p, options))) {
      const n = countWords(paragraph);
      if (words > 0 && words + n > options.maxWords) flush();
      group.push(paragraph);
      words += n;
      if (words >= options.targetWords) flush();
    }
    flush();
  }
  return chunks;
}
