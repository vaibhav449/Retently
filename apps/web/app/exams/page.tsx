import type { Exam } from "@repo/contracts";
import { listExams } from "@repo/revision";
import type { Metadata } from "next";
import Link from "next/link";
import { CalendarDays } from "lucide-react";
import { Suspense } from "react";
import { Loading, PageHeader, PageShell } from "@/components/page";
import { Empty, Panel, PanelBody, PanelHead } from "@/components/panel";
import { buttonVariants } from "@/components/ui/button";
import { pageExamDeps } from "@/lib/exams";
import { requireUser } from "@/lib/session";
import { DeleteExamButton } from "./exam-list";
import { daysLeftLabel, examDateLabel } from "./format";

export const metadata: Metadata = { title: "Exams · Retently" };

export default function ExamsPage({ searchParams }: PageProps<"/exams">) {
  return (
    <PageShell width="wide">
      <PageHeader
        title="Exams"
        description="Plan how much to review each day before an exam."
        action={
          <Link href="/exams/new" className={buttonVariants()}>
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
        <Empty
          icon={<CalendarDays aria-hidden />}
          title={includePast ? "No exams yet." : "No upcoming exams."}
        >
          Choose an exam date, the notes it covers, and how much you want to recall.
        </Empty>
      ) : (
        <Panel aria-labelledby="exam-list">
          <PanelHead id="exam-list" title={includePast ? "All exams" : "Upcoming exams"}>
            <span className="text-muted-foreground text-[0.8125rem]">{exams.length}</span>
          </PanelHead>
          <PanelBody>
            <ul className="divide-y">
              {exams.map((exam) => (
                <ExamRow key={exam.id} exam={exam} />
              ))}
            </ul>
          </PanelBody>
        </Panel>
      )}
      <Link
        href={includePast ? "/exams" : "/exams?past=1"}
        className="text-muted-foreground hover:text-foreground self-start rounded-sm text-sm transition-colors"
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
    <li className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 p-4 text-sm sm:px-5">
      <div className="flex min-w-0 flex-col gap-0.5">
        <p className="flex flex-wrap items-baseline gap-x-2.5">
          <Link
            href={`/exams/${exam.id}`}
            className="decoration-foreground/30 rounded-sm text-base font-medium underline-offset-4 hover:underline"
          >
            {examDateLabel(exam.exam_date)}
          </Link>
          <span className="text-muted-foreground">{daysLeftLabel(exam.days_left)}</span>
        </p>
        <p className="text-muted-foreground break-words">
          {titles.join(", ")} · target {Math.round(100 * exam.target_retention)}%
        </p>
      </div>
      <div className="flex flex-wrap items-center gap-1 max-sm:-ms-2.5">
        <Link
          href={`/exams/${exam.id}`}
          className={buttonVariants({ variant: "ghost", size: "sm" })}
          aria-label={`Forecast for ${label}`}
        >
          Forecast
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
