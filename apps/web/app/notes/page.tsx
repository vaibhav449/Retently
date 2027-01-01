import { ArrowUpRight, FileText, Layers3, NotebookPen, Search, Sparkles } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { Loading, PageHeader, PageShell } from "@/components/page";
import { buttonVariants } from "@/components/ui/button";
import { coverHue } from "@/lib/cover";
import { getDb } from "@/lib/db";
import { listDocuments } from "@/lib/documents";
import { listPdfSources } from "@/lib/pdf-sources";
import { hue } from "@/lib/sections";
import { requireUser } from "@/lib/session";
import { NewNoteButton } from "./new-note-button";
import { UploadPdfButton } from "./upload-pdf-button";

export const metadata: Metadata = { title: "Notes · Retently" };

const editedAt = new Intl.DateTimeFormat("en-IN", { dateStyle: "medium" });

export default function NotesPage() {
  return (
    <PageShell width="wide">
      <PageHeader
        section="notes"
        title="Your notes"
        description="Write or paste what you're studying, or upload a lecture PDF, then turn it into practice questions."
        action={
          <div className="flex flex-wrap items-center gap-3">
            <Link href="/notes/ask" className={buttonVariants({ variant: "outline", size: "lg" })}>
              <Search aria-hidden /> Ask my notes
            </Link>
            <UploadPdfButton />
            <NewNoteButton />
          </div>
        }
      />
      <Suspense fallback={<Loading>Loading your notes…</Loading>}>
        <NoteList />
      </Suspense>
    </PageShell>
  );
}

async function NoteList() {
  const user = await requireUser();
  const db = getDb();
  const [notes, pdfs, counts] = await Promise.all([
    listDocuments(db, user.id),
    listPdfSources(db, user.id),
    // Live questions per note (by document id) and per PDF (by source id).
    db.$queryRaw<{ id: string; n: number }[]>`
      SELECT coalesce(s.document_id, s.id)::text AS id, count(i.id)::int AS n
      FROM items i
      JOIN chunks c ON c.id = i.source_chunk_id
      JOIN sources s ON s.id = c.source_id
      WHERE s.owner_id = ${user.id} AND i.retired_at IS NULL
      GROUP BY 1`,
  ]);
  const questions = new Map(counts.map((row) => [row.id, row.n]));
  const tiles: Tile[] = [
    ...notes.map((note) => ({
      kind: "note" as const,
      id: note.id,
      title: note.title,
      href: `/notes/${note.id}`,
      date: note.updatedAt,
      meta: `Edited ${editedAt.format(note.updatedAt)}`,
    })),
    ...pdfs.map((pdf) => ({
      kind: "pdf" as const,
      id: pdf.id,
      title: pdf.title,
      href: `/notes/pdf/${pdf.id}`,
      date: pdf.createdAt,
      meta: `PDF · ${pdf._count.pages} ${pdf._count.pages === 1 ? "page" : "pages"}`,
    })),
  ].sort((a, b) => b.date.getTime() - a.date.getTime() || a.id.localeCompare(b.id));

  if (!tiles.length) {
    // Adapted from React Bits Pro `empty-state-5` (empty folder dropzone).
    return (
      <section
        className="flex min-h-72 flex-col items-center justify-center gap-4 rounded-[1.5rem] border-2 border-dashed border-(--hue)/35 bg-(--hue)/5 p-8 text-center"
        style={hue("var(--notes)")}
      >
        <span className="study-icon size-14 rounded-2xl" style={hue("var(--notes)")}>
          <NotebookPen aria-hidden className="size-6" />
        </span>
        <h2 className="font-display text-3xl font-bold">Start with a note</h2>
        <p className="text-muted-foreground max-w-sm text-sm">
          Add a few paragraphs from something you&apos;re studying. One tap turns it into practice
          questions.
        </p>
        <NewNoteButton />
      </section>
    );
  }

  return (
    <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {tiles.map((note) => {
        const color = coverHue(note.id);
        const count = questions.get(note.id) ?? 0;
        return (
          <li key={note.id} className="min-w-0">
            {/* A notebook tile (adapted from React Bits Pro `card-8`, selectable file tiles). */}
            <Link
              href={note.href}
              className="group bg-card flex h-full flex-col overflow-hidden rounded-[1.25rem] border shadow-sm transition-[transform,box-shadow] duration-200 hover:-translate-y-1 hover:shadow-[0_18px_40px_-20px_var(--hue)]"
              style={hue(color)}
            >
              <div
                className="note-cover flex h-28 items-end justify-between px-5 pb-3"
                style={hue(color)}
              >
                {note.kind === "pdf" ? (
                  <span className="flex items-center gap-2 text-(--hue) opacity-90">
                    <FileText aria-hidden className="size-10" />
                    <span className="font-display text-2xl font-bold">PDF</span>
                  </span>
                ) : (
                  <span className="font-display text-5xl leading-none font-bold text-(--hue) opacity-90">
                    {note.title.trim().charAt(0).toUpperCase() || "N"}
                  </span>
                )}
                <ArrowUpRight
                  aria-hidden
                  className="mb-1 size-5 text-(--hue) transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5"
                />
              </div>
              <div className="flex flex-1 flex-col gap-3 p-5">
                <h2 className="font-display line-clamp-2 text-xl leading-tight font-bold wrap-break-word">
                  {note.title}
                </h2>
                <div className="mt-auto flex items-center justify-between gap-2 text-xs">
                  <span className="text-muted-foreground">{note.meta}</span>
                  {count > 0 ? (
                    <span className="hue-chip" style={hue(color)}>
                      <Layers3 aria-hidden className="size-3" />
                      {count} {count === 1 ? "question" : "questions"}
                    </span>
                  ) : (
                    <span className="hue-chip" style={hue("var(--muted-foreground)")}>
                      <Sparkles aria-hidden className="size-3" />
                      No questions yet
                    </span>
                  )}
                </div>
              </div>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

/** A note or a PDF in the list. */
interface Tile {
  kind: "note" | "pdf";
  id: string;
  title: string;
  href: string;
  date: Date;
  meta: string;
}
