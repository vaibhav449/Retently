import { type ExamForecast, renderExamHeadline } from "@repo/contracts";
import { ExamError, forecastFor } from "@repo/revision";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { BackLink, Loading, PageHeader, PageShell } from "@/components/page";
import { Panel, PanelBody, PanelHead, Stat, type MemoryState } from "@/components/panel";
import { buttonVariants } from "@/components/ui/button";
import { pageExamDeps } from "@/lib/exams";
import { requireUser } from "@/lib/session";
import { addDays, dayLabels, daysLeftLabel, examDateLabel } from "../format";
import { DailyPlanBars, RecallHistogram } from "./bars";

export const metadata: Metadata = { title: "Exam forecast · Retently" };

export default function ExamForecastPage({ params }: PageProps<"/exams/[id]">) {
  return (
    <PageShell width="wide">
      <BackLink href="/exams">All exams</BackLink>
      <Suspense fallback={<Loading>Working out your plan…</Loading>}>
        <Forecast params={params} />
      </Suspense>
    </PageShell>
  );
}

async function Forecast({ params }: Pick<PageProps<"/exams/[id]">, "params">) {
  const user = await requireUser();
  const { id } = await params;
  let forecast: ExamForecast;
  try {
    forecast = await forecastFor(user.id, id, pageExamDeps());
  } catch (error) {
    // Someone else's exam looks exactly like a missing one.
    if (error instanceof ExamError && error.code === "not_found") notFound();
    throw error;
  }
  return <ForecastView forecast={forecast} />;
}

/** The forecast (ER5.2): the headline, the numbers, recall now vs with the plan, the daily plan. */
function ForecastView({ forecast }: { forecast: ExamForecast }) {
  const { exam, plan, items } = forecast;
  const targetPct = Math.round(100 * exam.target_retention);
  const today = addDays(exam.exam_date, -exam.days_left);
  const notes = exam.topic_keys.length;
  const open = items.total > 0 && forecast.status !== "exam_passed";

  return (
    <>
      <PageHeader
        title={`Exam on ${examDateLabel(exam.exam_date)}`}
        description={`${daysLeftLabel(exam.days_left)} · ${notes} ${notes === 1 ? "note" : "notes"} · ${items.total} ${items.total === 1 ? "question" : "questions"} · target ${targetPct}%`}
        action={
          <div className="flex flex-wrap gap-2">
            <Link
              href={`/exams/${exam.id}/edit`}
              className={buttonVariants({ variant: "outline" })}
            >
              Edit exam
            </Link>
            <Link href="/review" className={buttonVariants()}>
              Start today&apos;s review
            </Link>
          </div>
        }
      />

      <Panel aria-label="Readiness forecast">
        <PanelBody>
          <div className="flex gap-3 px-4 py-5 sm:py-6">
            <span
              aria-hidden
              className="mt-2 size-2.5 shrink-0 rounded-full sm:mt-2.5"
              style={{ background: `var(--${STATE[forecast.status]})` }}
            />
            <div className="flex flex-col gap-2">
              <p
                data-testid="exam-headline"
                className="max-w-3xl text-xl font-semibold text-pretty sm:text-2xl"
              >
                {renderExamHeadline(forecast.headline)}
              </p>
              {forecast.approximate && (
                <p className="text-muted-foreground text-sm">
                  Some of these questions are on an older scheduler, so their numbers are
                  approximate.
                </p>
              )}
            </div>
          </div>
          {forecast.status !== "no_items" && forecast.status !== "exam_passed" && (
            <dl className="bg-border grid grid-cols-2 gap-px border-t bg-clip-padding lg:grid-cols-4">
              <Stat label="Reviews needed a day" value={plan.required_per_day ?? "—"} />
              <Stat
                label="Plan for, a day"
                value={plan.recommended_per_day ?? "—"}
                hint={
                  plan.minutes_per_day !== null && plan.minutes_per_day > 0
                    ? `about ${plan.minutes_per_day} min`
                    : undefined
                }
              />
              <Stat label="Your daily slots" value={forecast.at_current_pace.slots_per_day} />
              <Stat
                label="At target if you stop now"
                value={`${forecast.if_nothing_more.at_target}/${items.total}`}
              />
            </dl>
          )}
        </PanelBody>
      </Panel>

      {open && (
        <Panel aria-labelledby="at-target">
          <PanelHead id="at-target" title="Questions at your target on exam day">
            <span className="text-muted-foreground text-[0.8125rem]">
              Out of {items.total}, at {targetPct}% recall or better
            </span>
          </PanelHead>
          <PanelBody>
            <dl className="bg-border grid gap-px sm:grid-cols-3">
              <Scenario
                label="If you stop now"
                count={forecast.if_nothing_more.at_target}
                total={items.total}
                color="bg-fading"
              />
              <Scenario
                label="At your current pace"
                count={forecast.at_current_pace.at_target}
                total={items.total}
                color="bg-foreground/70"
              />
              <Scenario
                label="With the plan"
                count={plan.at_target_with_plan}
                total={items.total}
                color="bg-solid"
              />
            </dl>
          </PanelBody>
        </Panel>
      )}

      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-2">
        {items.total > 0 && (
          <Panel aria-labelledby="recall">
            <PanelHead id="recall" title="Predicted recall on exam day" />
            <RecallHistogram
              now={forecast.if_nothing_more.histogram}
              withPlan={plan.histogram}
              targetPct={targetPct}
            />
          </Panel>
        )}

        <Panel aria-labelledby="daily-plan">
          <PanelHead id="daily-plan" title="Daily plan" />
          {plan.per_day.length > 0 ? (
            <DailyPlanBars
              perDay={plan.per_day}
              dayLabels={dayLabels(today, plan.per_day.length)}
            />
          ) : (
            <PanelBody className="text-muted-foreground p-4 text-sm">
              {forecast.status === "exam_passed"
                ? "This exam is over."
                : items.total === 0
                  ? "Nothing to plan until these notes have questions."
                  : "No study days are left before the exam."}
            </PanelBody>
          )}
        </Panel>
      </div>

      <footer className="text-muted-foreground flex max-w-3xl flex-col gap-2 text-[0.8125rem]">
        <p className="text-foreground font-medium">How this is worked out</p>
        <ul className="list-disc space-y-1 ps-4">
          {forecast.assumptions.map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ul>
      </footer>
    </>
  );
}

/** One way the next days could go: the share of questions at the target, and its bar. */
function Scenario({
  label,
  count,
  total,
  color,
}: {
  label: string;
  count: number;
  total: number;
  color: string;
}) {
  const share = Math.round((100 * count) / total);
  return (
    <div className="bg-background flex flex-col gap-2 p-4 sm:px-5">
      <dt className="text-muted-foreground text-[0.8125rem]">{label}</dt>
      <dd className="flex flex-col gap-3">
        <span className="text-2xl font-medium">{share}%</span>
        <span aria-hidden className="bg-foreground/8 h-1.5 overflow-hidden rounded-full">
          <span className={`block h-full rounded-full ${color}`} style={{ width: `${share}%` }} />
        </span>
      </dd>
    </div>
  );
}

/** The forecast's status, in the colour of the memory state it means (packages/docs/ui-design.md). */
const STATE: Record<ExamForecast["status"], MemoryState> = {
  on_track: "solid",
  tight: "fading",
  behind: "misconception",
  infeasible: "misconception",
  exam_passed: "fresh",
  no_items: "fresh",
};
