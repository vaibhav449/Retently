import { readCheck } from "@repo/ingest";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { BackLink, Loading, PageHeader, PageShell } from "@/components/page";
import { Panel, PanelBody, PanelHead } from "@/components/panel";
import { getDb } from "@/lib/db";
import { getPdfSource } from "@/lib/pdf-sources";
import { requireUser } from "@/lib/session";
import { CheckNotes } from "../../[id]/check-notes";
import { GenerateQuestions } from "../../[id]/generate-questions";

export const metadata: Metadata = { title: "PDF · Retently" };

const uploadedAt = new Intl.DateTimeFormat("en-IN", { dateStyle: "medium" });

export default function PdfPage({ params }: PageProps<"/notes/pdf/[id]">) {
  return (
    <PageShell width="wide">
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
    <>
      <PageHeader
        title={<span className="wrap-break-word">{pdf.title}</span>}
        description={`PDF · ${pdf.pages.length} ${pdf.pages.length === 1 ? "page" : "pages"} · uploaded ${uploadedAt.format(pdf.createdAt)} · text read from ${withText} of ${pdf.pages.length} pages · ${total} ${total === 1 ? "question" : "questions"}`}
      />
      <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-[minmax(0,1fr)_20rem]">
        <Panel aria-labelledby="pages" className="max-xl:order-last">
          <PanelHead id="pages" title="What Retently read" />
          <PanelBody>
            <ol className="divide-y">
              {pdf.pages.map((page) => {
                const count = pdf.questions.get(page.page) ?? 0;
                return (
                  <li
                    key={page.page}
                    id={`page-${page.page}`}
                    className="flex scroll-mt-20 flex-col gap-2 p-4 sm:px-6 sm:py-5"
                  >
                    <p className="text-muted-foreground flex items-center justify-between gap-2 text-[0.8125rem]">
                      <span className="text-foreground font-medium">Page {page.page}</span>
                      {count > 0 && `${count} ${count === 1 ? "question" : "questions"}`}
                    </p>
                    {page.text.trim() ? (
                      <p className="text-sm leading-relaxed wrap-break-word whitespace-pre-line">
                        {page.text}
                      </p>
                    ) : (
                      <p className="text-muted-foreground text-sm">No text on this page.</p>
                    )}
                  </li>
                );
              })}
            </ol>
          </PanelBody>
        </Panel>
        <div className="flex min-w-0 flex-col gap-4">
          <Panel aria-labelledby="practice">
            <PanelHead id="practice" title="Practice questions" />
            <PanelBody className="flex flex-col gap-3 p-3">
              <p className="text-muted-foreground text-sm">
                One question per passage. Each one cites the page it came from.
              </p>
              <GenerateQuestions
                endpoint={`/api/sources/${pdf.id}/questions`}
                sourceId={pdf.id}
                disabled={false}
              />
            </PanelBody>
          </Panel>
          <CheckNotes sourceId={pdf.id} initial={await readCheck(getDb(), pdf.id)} />
        </div>
      </div>
    </>
  );
}
