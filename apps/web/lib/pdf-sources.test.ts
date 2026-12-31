import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { readFileSync } from "node:fs";
import type { Database } from "@repo/db";
import { afterEach, describe, expect, it, vi } from "vitest";
import { type FileStore, localFileStore, MAX_PDF_BYTES, pdfTitle, uploadPdf } from "./pdf-sources";

const PDF = new Uint8Array(
  readFileSync(new URL("../../../packages/ingest/src/fixtures/two-slides.pdf", import.meta.url)),
);
const NO_TEXT = new Uint8Array(
  readFileSync(new URL("../../../packages/ingest/src/fixtures/no-text.pdf", import.meta.url)),
);

const file = (name: string, bytes: Uint8Array, size = bytes.length) => ({
  name,
  size,
  bytes: () => Promise.resolve(bytes),
});

function fakes(create = vi.fn().mockResolvedValue({})) {
  const files: FileStore & { put: ReturnType<typeof vi.fn>; remove: ReturnType<typeof vi.fn> } = {
    put: vi.fn().mockResolvedValue(undefined),
    remove: vi.fn().mockResolvedValue(undefined),
  };
  const db = { source: { create } } as unknown as Database;
  return { db, files, create };
}

describe("uploadPdf", () => {
  it("stores the file and a source with one row per page", async () => {
    const { db, files, create } = fakes();
    const result = await uploadPdf({ db, files }, "user-1", file("OS_Lecture 3.pdf", PDF));

    expect(result.status).toBe(201);
    if (result.status !== 201) return;
    expect(result.body).toMatchObject({ title: "OS Lecture 3", pages: 2 });
    const key = `pdf/${result.body.source_id}.pdf`;
    expect(files.put).toHaveBeenCalledWith(key, PDF);
    const data = create.mock.calls[0]?.[0].data;
    expect(data).toMatchObject({
      id: result.body.source_id,
      ownerId: "user-1",
      kind: "pdf",
      fileKey: key,
    });
    expect(data.pages.create.map((p: { page: number }) => p.page)).toEqual([1, 2]);
    expect(data.pages.create[1].text).toMatch(/^Round robin\n\n/);
  });

  it.each([
    ["an empty file", file("a.pdf", new Uint8Array()), 400, "no_file"],
    ["a file over the size limit", file("a.pdf", PDF, MAX_PDF_BYTES + 1), 413, "too_large"],
    [
      "a file that is not a PDF",
      file("a.pdf", new TextEncoder().encode("hello")),
      400,
      "not_a_pdf",
    ],
    ["a PDF with no text", file("scan.pdf", NO_TEXT), 422, "no_text"],
  ])("refuses %s, storing nothing", async (_, upload, status, error) => {
    const { db, files, create } = fakes();
    const result = await uploadPdf({ db, files }, "user-1", upload);
    expect(result).toMatchObject({ status, body: { error } });
    expect(files.put).not.toHaveBeenCalled();
    expect(create).not.toHaveBeenCalled();
  });

  it("removes the file again when the database write fails", async () => {
    const { db, files } = fakes(vi.fn().mockRejectedValue(new Error("db down")));
    await expect(uploadPdf({ db, files }, "user-1", file("a.pdf", PDF))).rejects.toThrow("db down");
    expect(files.remove).toHaveBeenCalledWith(files.put.mock.calls[0]?.[0]);
  });
});

describe("pdfTitle", () => {
  it("drops the extension and tidies the name", () => {
    expect(pdfTitle("Lecture_03  Scheduling.PDF")).toBe("Lecture 03 Scheduling");
    expect(pdfTitle(".pdf")).toBe("Untitled PDF");
  });
});

describe("localFileStore", () => {
  let root: string | undefined;
  afterEach(async () => {
    if (root) await rm(root, { recursive: true, force: true });
  });

  it("writes under its folder and never outside it", async () => {
    root = await mkdtemp(path.join(tmpdir(), "retently-files-"));
    const store = localFileStore(root);
    await store.put("pdf/a.pdf", new Uint8Array([1, 2, 3]));
    expect([...(await readFile(path.join(root, "pdf", "a.pdf")))]).toEqual([1, 2, 3]);
    await expect(store.put("../escape.pdf", new Uint8Array([1]))).rejects.toThrow("Bad file key");
    await store.remove("pdf/a.pdf");
    await expect(readFile(path.join(root, "pdf", "a.pdf"))).rejects.toThrow();
  });
});
