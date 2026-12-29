import type { Exam } from "@repo/contracts";
import { ExamError, getExam } from "@repo/revision";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { BackLink, Loading, PageHeader, PageShell } from "@/components/page";
import { pageExamDeps } from "@/lib/exams";
import { requireUser } from "@/lib/session";
import { ExamForm } from "../../exam-form";
import { setupProps } from "../../setup";

export const metadata: Metadata = { title: "Edit exam · Retently" };

export default function EditExamPage({ params }: PageProps<"/exams/[id]/edit">) {
  return (
    <PageShell>
      <BackLink href="/exams">All exams</BackLink>
      <PageHeader section="exams" title="Edit exam" />
      <Suspense fallback={<Loading>Loading your exam…</Loading>}>
        <EditExam params={params} />
      </Suspense>
    </PageShell>
  );
}

async function EditExam({ params }: Pick<PageProps<"/exams/[id]/edit">, "params">) {
  const user = await requireUser();
  const { id } = await params;
  let exam: Exam;
  try {
    exam = await getExam(user.id, id, pageExamDeps());
  } catch (error) {
    if (error instanceof ExamError && error.code === "not_found") notFound();
    throw error;
  }
  const readable = exam.scope.filter((entry) => entry.title !== null).map((entry) => entry.key);
  return (
    <ExamForm
      {...await setupProps(user.id)}
      exam={{
        id: exam.id,
        exam_date: exam.exam_date,
        topic_keys: readable,
        target_retention: exam.target_retention,
        deletedNotes: exam.topic_keys.length - readable.length,
      }}
    />
  );
}
