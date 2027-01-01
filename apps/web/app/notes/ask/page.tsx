import type { Metadata } from "next";
import { Suspense } from "react";
import { BackLink, Loading, PageHeader, PageShell } from "@/components/page";
import { requireUser } from "@/lib/session";
import { AskForm } from "./ask-form";

export const metadata: Metadata = { title: "Ask my notes · Retently" };

export default function AskPage() {
  return (
    <PageShell>
      <BackLink href="/notes">All notes</BackLink>
      <PageHeader
        section="notes"
        title="Ask my notes"
        description="Ask in your own words. The answer comes only from your notes and PDFs, with the lines it is based on."
      />
      <Suspense fallback={<Loading>Opening your notes…</Loading>}>
        <SignedInAsk />
      </Suspense>
    </PageShell>
  );
}

async function SignedInAsk() {
  await requireUser();
  return <AskForm />;
}
