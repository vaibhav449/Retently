import type { Metadata } from "next";
import { Suspense } from "react";
import { BackLink, Loading, PageHeader, PageShell } from "@/components/page";
import { requireUser } from "@/lib/session";
import { ExamForm } from "../exam-form";
import { setupProps } from "../setup";

export const metadata: Metadata = { title: "Plan for an exam · Retently" };

export default function NewExamPage() {
  return (
    <PageShell>
      <BackLink href="/exams">All exams</BackLink>
      <PageHeader
        section="exams"
        title="Plan for an exam"
        description="Pick the date, the notes it covers and how much you want to remember on the day."
      />
      <Suspense fallback={<Loading>Loading your notes…</Loading>}>
        <NewExam />
      </Suspense>
    </PageShell>
  );
}

async function NewExam() {
  const user = await requireUser();
  return <ExamForm {...await setupProps(user.id)} />;
}
