import { type ExamForecast, renderExamHeadline } from "@repo/contracts";
import { ExamError, forecastFor } from "@repo/revision";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { CalendarClock, Pencil, Repeat } from "lucide-react";
import { type ReactNode, Suspense } from "react";
import { BackLink, Loading, PageShell } from "@/components/page";
import { InstrumentDial } from "@/components/react-bits/instrument-dial";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { pageExamDeps } from "@/lib/exams";
import { requireUser } from "@/lib/session";
import { hue } from "@/lib/sections";
import { cn } from "@/lib/utils";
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
  const tone = STATUS_TONE[forecast.status];
  const share = (n: number) => (items.total > 0 ? Math.round((100 * n) / items.total) : 0);

  return (
    <div className="flex flex-col gap-6">
      <div className="flex items-start gap-4">
        <span className="study-icon size-13 shrink-0 rounded-2xl" style={hue("var(--exams)")}>
          <CalendarClock aria-hidden className="size-6" />
        </span>
        <div className="flex flex-col gap-1">
          <h1 className="font-display text-3xl leading-tight font-bold tracking-tight sm:text-5xl">
            Exam on {examDateLabel(exam.exam_date)}
          </h1>
          <p className="text-muted-foreground text-sm">
            {daysLeftLabel(exam.days_left)} · {notes} {notes === 1 ? "note" : "notes"} ·{" "}
            {items.total} {items.total === 1 ? "question" : "questions"} · target {targetPct}%
          </p>
        </div>
      </div>

      <Card
        className="rounded-[1.5rem] border-l-4 border-(--hue) bg-(--hue)/6 ring-(--hue)/20 [--card-spacing:--spacing(5)] sm:[--card-spacing:--spacing(7)]"
        style={hue(tone.css)}
      >
        <CardHeader className="gap-2">
          <p className="eyebrow text-(--hue)">Readiness forecast · {tone.label}</p>
          <CardTitle>
            <p
              data-testid="exam-headline"
              className="font-display max-w-3xl text-2xl leading-tight font-bold tracking-tight sm:text-3xl"
            >
              {renderExamHeadline(forecast.headline)}
            </p>
          </CardTitle>
          {forecast.approximate && (
            <CardDescription>
              Some of these questions are on an older scheduler, so their numbers are approximate.
            </CardDescription>
          )}
        </CardHeader>
        {forecast.status !== "no_items" && forecast.status !== "exam_passed" && (
          <CardContent>
            <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <Stat label="Reviews needed a day">{plan.required_per_day ?? "—"}</Stat>
              <Stat label="Plan for, a day">
                {plan.recommended_per_day ?? "—"}
                {plan.minutes_per_day !== null && plan.minutes_per_day > 0 && (
                  <span className="text-muted-foreground text-sm font-normal">
                    {" "}
                    (~{plan.minutes_per_day} min)
                  </span>
                )}
              </Stat>
              <Stat label="Your daily slots">{forecast.at_current_pace.slots_per_day}</Stat>
              <Stat label="At target if you stop now">
                {forecast.if_nothing_more.at_target}/{items.total}
              </Stat>
            </dl>
          </CardContent>
        )}
      </Card>

      {items.total > 0 && forecast.status !== "exam_passed" && (
        <section className="study-panel flex flex-col gap-2" aria-labelledby="dials">
          <h2 id="dials" className="font-display text-xl font-bold">
            Questions at your target on exam day
          </h2>
          <p className="text-muted-foreground text-sm">
            Out of {items.total}, at {targetPct}% recall or better.
          </p>
          {/* React Bits Starter `instrument-dial`: each needle sweeps to its share. */}
          <InstrumentDial
            variant="gauge"
            accentColor={tone.hex}
            size={190}
            stats={[
              {
                label: "If you stop now",
                value: share(forecast.if_nothing_more.at_target),
                unit: "%",
              },
              {
                label: "At your current pace",
                value: share(forecast.at_current_pace.at_target),
                unit: "%",
              },
              { label: "With the plan", value: share(plan.at_target_with_plan), unit: "%" },
            ]}
          />
        </section>
      )}

      <div className={cn("grid items-start gap-4", items.total > 0 && "lg:grid-cols-2")}>
        {items.total > 0 && (
          <section className="study-panel flex flex-col gap-3">
            <h2 className="font-display text-xl font-bold">Predicted recall on exam day</h2>
            <RecallHistogram
              now={forecast.if_nothing_more.histogram}
              withPlan={plan.histogram}
              targetPct={targetPct}
            />
          </section>
        )}

        <section className="study-panel flex flex-col gap-3">
          <h2 className="font-display text-xl font-bold">Daily plan</h2>
          {plan.per_day.length > 0 ? (
            <DailyPlanBars
              perDay={plan.per_day}
              dayLabels={dayLabels(today, plan.per_day.length)}
            />
          ) : (
            <p className="text-muted-foreground text-sm">
              {forecast.status === "exam_passed"
                ? "This exam is over."
                : items.total === 0
                  ? "Nothing to plan until these notes have questions."
                  : "No study days are left before the exam."}
            </p>
          )}
        </section>
      </div>

      <footer className="text-muted-foreground flex flex-col gap-2 border-t pt-4 text-xs">
        <p className="font-medium">How this is worked out</p>
        <ul className="list-disc space-y-1 pl-4">
          {forecast.assumptions.map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ul>
      </footer>

      <nav className="flex flex-wrap gap-2">
        <Link
          href="/review"
          className={cn(
            buttonVariants({ size: "lg" }),
            "bg-review hover:bg-review/90 text-white dark:text-[#0b0d17]",
          )}
        >
          <Repeat aria-hidden />
          Start today&apos;s review
        </Link>
        <Link href={`/exams/${exam.id}/edit`} className={buttonVariants({ variant: "outline" })}>
          <Pencil aria-hidden />
          Edit exam
        </Link>
      </nav>
    </div>
  );
}

function Stat({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="bg-card flex flex-col gap-1 rounded-lg border p-3">
      <dt className="text-muted-foreground text-xs">{label}</dt>
      <dd className="font-display text-2xl font-bold tabular-nums">{children}</dd>
    </div>
  );
}

/** The forecast's status as a colour (packages/docs/ui-design.md §2). */
const STATUS_TONE: Record<ExamForecast["status"], { label: string; css: string; hex: string }> = {
  on_track: { label: "On track", css: "var(--solid)", hex: "#10b981" },
  tight: { label: "Tight", css: "var(--fading)", hex: "#f59e0b" },
  behind: { label: "Behind", css: "var(--misconception)", hex: "#f43f5e" },
  infeasible: { label: "Out of reach", css: "var(--misconception)", hex: "#f43f5e" },
  exam_passed: { label: "Over", css: "var(--muted-foreground)", hex: "#64748b" },
  no_items: { label: "No questions yet", css: "var(--exams)", hex: "#f97316" },
};
