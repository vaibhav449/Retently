import { FileText, NotebookText, Search } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { Loading, PageHeader, PageShell } from "@/components/page";
import { Empty, Panel, PanelBody, PanelHead, RowLink } from "@/components/panel";
import { buttonVariants } from "@/components/ui/button";
import { getDb } from "@/lib/db";
import { listDocuments } from "@/lib/documents";
import { listPdfSources } from "@/lib/pdf-sources";
import { requireUser } from "@/lib/session";
import { NewNoteButton } from "./new-note-button";
import { UploadPdfButton } from "./upload-pdf-button";

export const metadata: Metadata = { title: "Notes · Retently" };

const editedAt = new Intl.DateTimeFormat("en-IN", { dateStyle: "medium" });

export default function NotesPage() {
  return (
    <PageShell width="wide">
      <PageHeader
        title="Your notes"
        description="Write or paste what you're studying, or upload a lecture PDF, then turn it into practice questions."
        action={
          <div className="flex flex-wrap items-center gap-2">
            <Link href="/notes/ask" className={buttonVariants({ variant: "outline" })}>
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
  const rows: Row[] = [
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

  if (!rows.length) {
    return (
      <Empty
        icon={<NotebookText aria-hidden />}
        title="Start with a note"
        action={<NewNoteButton />}
      >
        Add a few paragraphs from something you&apos;re studying. One tap turns it into practice
        questions.
      </Empty>
    );
  }

  return (
    <Panel aria-labelledby="all-notes">
      <PanelHead id="all-notes" title="Notes and PDFs">
        <span className="text-muted-foreground text-[0.8125rem]">{rows.length}</span>
      </PanelHead>
      <PanelBody>
        <ul className="divide-y">
          {rows.map((row) => {
            const Icon = row.kind === "pdf" ? FileText : NotebookText;
            const count = questions.get(row.id) ?? 0;
            return (
              <li key={row.id}>
                <RowLink href={row.href}>
                  <Icon aria-hidden className="text-muted-foreground size-4 shrink-0" />
                  <span className="grid min-w-0 flex-1 gap-x-6 gap-y-0.5 sm:grid-cols-[minmax(0,1fr)_8.5rem_9.5rem]">
                    <span className="line-clamp-2 font-medium wrap-break-word">{row.title}</span>
                    <span className="text-muted-foreground flex flex-wrap gap-x-3 sm:contents">
                      <span>
                        {count === 0
                          ? "No questions yet"
                          : `${count} ${count === 1 ? "question" : "questions"}`}
                      </span>
                      <span>{row.meta}</span>
                    </span>
                  </span>
                </RowLink>
              </li>
            );
          })}
        </ul>
      </PanelBody>
    </Panel>
  );
}

/** A note or a PDF in the list. */
interface Row {
  kind: "note" | "pdf";
  id: string;
  title: string;
  href: string;
  date: Date;
  meta: string;
}
