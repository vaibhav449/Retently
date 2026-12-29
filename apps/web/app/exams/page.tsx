import type { Exam } from "@repo/contracts";
import { listExams } from "@repo/revision";
import type { Metadata } from "next";
import Link from "next/link";
import { ArrowUpRight, CalendarClock, CalendarPlus } from "lucide-react";
import { Suspense } from "react";
import { Loading, PageHeader, PageShell } from "@/components/page";
import { buttonVariants } from "@/components/ui/button";
import { pageExamDeps } from "@/lib/exams";
import { requireUser } from "@/lib/session";
import { hue } from "@/lib/sections";
import { cn } from "@/lib/utils";
import { DeleteExamButton } from "./exam-list";
import { daysLeftLabel, examDateLabel } from "./format";

export const metadata: Metadata = { title: "Exams · Retently" };

export default function ExamsPage({ searchParams }: PageProps<"/exams">) {
  return (
    <PageShell width="wide">
      <PageHeader
        section="exams"
        title="Exams"
        description="Plan how much to review each day before an exam."
        action={
          <Link
            href="/exams/new"
            className={cn(
              buttonVariants({ size: "lg" }),
              "bg-exams hover:bg-exams/90 text-white dark:text-[#0b0d17]",
            )}
          >
            <CalendarPlus aria-hidden />
            Plan for an exam
          </Link>
        }
      />
      <Suspense fallback={<Loading>Loading your exams…</Loading>}>
        <ExamList searchParams={searchParams} />
      </Suspense>
    </PageShell>
  );
}

async function ExamList({ searchParams }: Pick<PageProps<"/exams">, "searchParams">) {
  const user = await requireUser();
  const includePast = (await searchParams).past === "1";
  const { exams } = await listExams(user.id, { includePast }, pageExamDeps());

  return (
    <div className="flex flex-col gap-4">
      {exams.length === 0 ? (
        <div className="study-panel flex min-h-64 flex-col items-center justify-center gap-3 text-center">
          <span className="study-icon size-14 rounded-2xl" style={hue("var(--exams)")}>
            <CalendarClock aria-hidden className="size-6" />
          </span>
          <h2 className="font-display text-3xl font-bold">
            {includePast ? "No exams yet." : "No upcoming exams."}
          </h2>
          <p className="text-muted-foreground max-w-xs text-sm">
            Choose an exam date, the notes it covers, and how much you want to recall.
          </p>
        </div>
      ) : (
        <ul className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {exams.map((exam) => (
            <ExamRow key={exam.id} exam={exam} />
          ))}
        </ul>
      )}
      <Link
        href={includePast ? "/exams" : "/exams?past=1"}
        className="text-muted-foreground hover:text-foreground self-start text-sm font-medium"
      >
        {includePast ? "Hide past exams" : "Show past exams"}
      </Link>
    </div>
  );
}

function ExamRow({ exam }: { exam: Exam }) {
  const label = `the exam on ${examDateLabel(exam.exam_date)}`;
  const titles = exam.scope.map((entry) => entry.title ?? "(deleted note)");
  return (
    <li className="study-panel relative flex min-w-0 flex-col gap-4 overflow-hidden">
      <span aria-hidden className="bg-exams absolute inset-x-0 top-0 h-1" />
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Link
          href={`/exams/${exam.id}`}
          className="font-display flex items-center gap-3 text-xl leading-tight font-bold underline-offset-4 hover:underline"
        >
          <span className="study-icon shrink-0" style={hue("var(--exams)")}>
            <CalendarClock aria-hidden className="size-4.5" />
          </span>
          {examDateLabel(exam.exam_date)}
        </Link>
        <span
          className={cn(
            "rounded-full px-2.5 py-0.5 text-xs font-medium",
            exam.status === "past"
              ? "bg-muted text-muted-foreground"
              : "bg-exams/12 text-exams font-semibold",
          )}
        >
          {daysLeftLabel(exam.days_left)}
        </span>
      </div>
      <p className="text-muted-foreground flex-1 break-words text-sm">
        {titles.join(", ")} · target {Math.round(100 * exam.target_retention)}%
      </p>
      <div className="flex flex-wrap items-center gap-2 border-t pt-3">
        <Link
          href={`/exams/${exam.id}`}
          className={buttonVariants({ variant: "secondary", size: "sm" })}
          aria-label={`Forecast for ${label}`}
        >
          Forecast <ArrowUpRight aria-hidden />
        </Link>
        <Link
          href={`/exams/${exam.id}/edit`}
          className={buttonVariants({ variant: "ghost", size: "sm" })}
          aria-label={`Edit ${label}`}
        >
          Edit
        </Link>
        <DeleteExamButton examId={exam.id} label={label} />
      </div>
    </li>
  );
}
