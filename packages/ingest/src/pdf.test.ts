import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { chunkPdfPages, extractPdfPages, isPdf, PdfError, pageText } from "./pdf";

const fixture = (name: string) =>
  new Uint8Array(readFileSync(new URL(`./fixtures/${name}`, import.meta.url)));

describe("pageText", () => {
  it("rejoins wrapped lines and keeps a slide title on its own", () => {
    expect(pageText("Round robin\nEach process gets a\nfixed time slice.")).toBe(
      "Round robin\n\nEach process gets a fixed time slice.",
    );
  });

  it("keeps paragraph breaks, and keeps a line-end hyphen without adding a space", () => {
    expect(pageText("A first para-\ngraph here.\n\nA second one.")).toBe(
      "A first para-graph here.\n\nA second one.",
    );
  });

  it("does not take a sentence for a title", () => {
    expect(pageText("It is short.\nThen more text follows.")).toBe(
      "It is short. Then more text follows.",
    );
  });
});

describe("extractPdfPages", () => {
  it("reads every page of a text PDF, in order", async () => {
    const pages = await extractPdfPages(fixture("two-slides.pdf"));
    expect(pages).toHaveLength(2);
    expect(pages[0]).toMatch(/^CPU scheduling\n\nThe CPU scheduler picks which ready process/);
    expect(pages[1]).toMatch(/^Round robin\n\n/);
    // Wrapped lines are joined: no line break left inside a paragraph.
    expect(pages[1]?.split("\n\n")[1]).not.toContain("\n");
  });

  it("refuses bytes that are not a PDF", async () => {
    expect(isPdf(new TextEncoder().encode("hello"))).toBe(false);
    await expect(extractPdfPages(new TextEncoder().encode("hello"))).rejects.toMatchObject({
      code: "not_a_pdf",
    });
  });

  it("refuses a PDF with no text, like a scan", async () => {
    const error = await extractPdfPages(fixture("no-text.pdf")).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(PdfError);
    expect(error).toMatchObject({ code: "no_text" });
  });

  it("refuses a damaged PDF", async () => {
    const damaged = fixture("two-slides.pdf").slice(0, 400);
    await expect(extractPdfPages(damaged)).rejects.toMatchObject({ code: "unreadable" });
  });
});

describe("chunkPdfPages", () => {
  const long = (n: number) => Array.from({ length: n }, (_, i) => `word${i}`).join(" ");

  it("makes one chunk per page with its page number and title as heading", () => {
    const chunks = chunkPdfPages(
      [
        { page: 1, text: "Lecture 3\n\nShort title slide." },
        { page: 2, text: `Round robin\n\n${long(40)}.` },
        { page: 3, text: `${long(30)}.` },
      ],
      "OS lecture",
    );
    expect(chunks.map((c) => [c.pageStart, c.pageEnd, c.heading])).toEqual([
      [2, 2, "OS lecture › Round robin"],
      [3, 3, "OS lecture"],
    ]);
    expect(chunks[0]?.text.startsWith("word0")).toBe(true);
  });

  it("splits a long page at sentence ends and never crosses pages", () => {
    const sentence = `${long(50)}.`;
    const chunks = chunkPdfPages(
      [{ page: 4, text: Array.from({ length: 8 }, () => sentence).join(" ") }],
      "Book",
    );
    expect(chunks.length).toBeGreaterThan(1);
    for (const chunk of chunks) {
      expect(chunk.pageStart).toBe(4);
      expect(chunk.words).toBeLessThanOrEqual(300);
    }
  });

  it("keeps a repeated passage once, at its first page", () => {
    const text = `Agenda\n\n${long(20)}.`;
    const chunks = chunkPdfPages(
      [
        { page: 1, text },
        { page: 9, text },
      ],
      "Slides",
    );
    expect(chunks.map((c) => c.pageStart)).toEqual([1]);
  });

  it("is deterministic", () => {
    const pages = [{ page: 1, text: `Title\n\n${long(60)}.` }];
    expect(chunkPdfPages(pages, "T")).toEqual(chunkPdfPages(pages, "T"));
  });
});
