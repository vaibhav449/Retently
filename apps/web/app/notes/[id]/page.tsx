import { readCheck } from "@repo/ingest";
import type { JSONContent } from "@tiptap/react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { BackLink, Loading, PageShell } from "@/components/page";
import { getDb } from "@/lib/db";
import { getDocument } from "@/lib/documents";
import { requireUser } from "@/lib/session";
import { NoteEditor } from "./note-editor";
import { NoteHeader } from "./note-header";

export const metadata: Metadata = { title: "Note · Retently" };

export default function NotePage({ params }: PageProps<"/notes/[id]">) {
  return (
    <PageShell width="wide">
      <BackLink href="/notes">All notes</BackLink>
      <Suspense fallback={<Loading>Loading your note…</Loading>}>
        <Note params={params} />
      </Suspense>
    </PageShell>
  );
}

async function Note({ params }: Pick<PageProps<"/notes/[id]">, "params">) {
  const user = await requireUser();
  const { id } = await params;
  const note = await getDocument(getDb(), user.id, id);
  // Someone else's note looks exactly like a missing one.
  if (!note) notFound();

  return (
    <div className="flex flex-col gap-6">
      <NoteHeader id={note.id} title={note.title} />
      <NoteEditor
        documentId={note.id}
        sourceId={note.source?.id ?? null}
        // Written only by this editor, so it is TipTap JSON (or null before the first save).
        initialContent={note.contentJson as JSONContent | null}
        initialVersion={note.version}
        initialCheck={note.source ? await readCheck(getDb(), note.source.id) : null}
      />
    </div>
  );
}
