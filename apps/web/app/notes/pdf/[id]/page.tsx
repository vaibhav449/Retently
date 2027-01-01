import { readCheck } from "@repo/ingest";
import { FileText, Layers3 } from "lucide-react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { BackLink, Loading, PageShell } from "@/components/page";
import { getDb } from "@/lib/db";
import { getPdfSource } from "@/lib/pdf-sources";
import { hue } from "@/lib/sections";
import { requireUser } from "@/lib/session";
import { CheckNotes } from "../../[id]/check-notes";
import { GenerateQuestions } from "../../[id]/generate-questions";

export const metadata: Metadata = { title: "PDF · Retently" };

const uploadedAt = new Intl.DateTimeFormat("en-IN", { dateStyle: "medium" });

export default function PdfPage({ params }: PageProps<"/notes/pdf/[id]">) {
  return (
    <PageShell>
      <BackLink href="/notes">All notes</BackLink>
      <Suspense fallback={<Loading>Loading your PDF…</Loading>}>
        <Pdf params={params} />
      </Suspense>
    </PageShell>
  );
}

async function Pdf({ params }: Pick<PageProps<"/notes/pdf/[id]">, "params">) {
  const user = await requireUser();
  const { id } = await params;
  const pdf = await getPdfSource(getDb(), user.id, id);
  // Someone else's PDF looks exactly like a missing one.
  if (!pdf) notFound();

  const total = [...pdf.questions.values()].reduce((sum, n) => sum + n, 0);
  const withText = pdf.pages.filter((page) => page.text.trim()).length;

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-3">
        <span className="hue-chip self-start" style={hue("var(--notes)")}>
          <FileText aria-hidden className="size-3.5" />
          PDF · {pdf.pages.length} {pdf.pages.length === 1 ? "page" : "pages"}
        </span>
        <h1 className="font-display text-3xl leading-tight font-bold tracking-tight wrap-break-word sm:text-4xl">
          {pdf.title}
        </h1>
        <p className="text-muted-foreground text-sm">
          Uploaded {uploadedAt.format(pdf.createdAt)} · text read from {withText} of{" "}
          {pdf.pages.length} pages · {total} {total === 1 ? "question" : "questions"}
        </p>
      </div>

      <section className="study-panel flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-col gap-1">
          <h2 className="font-display text-xl font-bold">Practice questions</h2>
          <p className="text-muted-foreground text-sm">
            One question per passage. Each one cites the page it came from.
          </p>
        </div>
        <GenerateQuestions
          endpoint={`/api/sources/${pdf.id}/questions`}
          sourceId={pdf.id}
          disabled={false}
        />
      </section>

      <CheckNotes sourceId={pdf.id} initial={await readCheck(getDb(), pdf.id)} />

      <section aria-labelledby="pages" className="flex flex-col gap-3">
        <h2 id="pages" className="font-display text-xl font-bold">
          What Retently read
        </h2>
        <ol className="flex flex-col gap-3">
          {pdf.pages.map((page) => {
            const count = pdf.questions.get(page.page) ?? 0;
            return (
              <li
                key={page.page}
                id={`page-${page.page}`}
                className="study-panel flex scroll-mt-28 flex-col gap-2"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-muted-foreground text-xs font-semibold tracking-wide uppercase">
                    Page {page.page}
                  </span>
                  {count > 0 && (
                    <span className="hue-chip" style={hue("var(--notes)")}>
                      <Layers3 aria-hidden className="size-3" />
                      {count} {count === 1 ? "question" : "questions"}
                    </span>
                  )}
                </div>
                {page.text.trim() ? (
                  <p className="text-sm leading-relaxed whitespace-pre-line">{page.text}</p>
                ) : (
                  <p className="text-muted-foreground text-sm italic">No text on this page.</p>
                )}
              </li>
            );
          })}
        </ol>
      </section>
    </div>
  );
}
