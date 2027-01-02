import type { DuelSummary } from "@repo/contracts";
import { itemsReadableBy } from "@repo/db";
import { listDuels } from "@repo/duels";
import { DEFAULT_QUEUE, listExams, userRevisionSettings } from "@repo/revision";
import { ArrowRight, Check } from "lucide-react";
import Link from "next/link";
import { Suspense } from "react";
import { ActivityHeatmap } from "@/components/activity-heatmap";
import { AppShell } from "@/components/app-shell";
import { Loading, PageHeader, PageShell } from "@/components/page";
import { Panel, PanelBody, PanelHead, PanelLink, RowLink, Stat, Stats } from "@/components/panel";
import { SegmentedProgress } from "@/components/question";
import { ReviewBudget } from "@/components/review-budget";
import { buttonVariants } from "@/components/ui/button";
import { loadActivity } from "@/lib/activity";
import { getDb } from "@/lib/db";
import { duelDeps } from "@/lib/duels";
import { pageExamDeps } from "@/lib/exams";
import { requireUser } from "@/lib/session";
import { cn } from "@/lib/utils";
import { RefreshOnDuelUpdates } from "./duels/refresh-on-updates";
import { summaryLine } from "./duels/text";
import { daysLeftLabel, examDateLabel } from "./exams/format";

export default function Home() {
  return (
    <AppShell section="today">
      <PageShell width="wide">
        <Suspense fallback={<Loading>Opening your study desk…</Loading>}>
          <Dashboard />
        </Suspense>
      </PageShell>
    </AppShell>
  );
}

function greeting(now: Date, timeZone: string) {
  const hour = Number(
    new Intl.DateTimeFormat("en-US", { hour: "numeric", hourCycle: "h23", timeZone }).format(now),
  );
  return hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";
}

async function Dashboard() {
  const user = await requireUser();
  const db = getDb();
  const now = new Date();
  const settings = await userRevisionSettings(db, user.id, DEFAULT_QUEUE);
  const [notes, notesCount, questions, reviews, { exams }, activity, duels] = await Promise.all([
    db.document.findMany({
      where: { ownerId: user.id },
      orderBy: [{ updatedAt: "desc" }, { id: "asc" }],
      take: 4,
      select: { id: true, title: true, updatedAt: true },
    }),
    db.document.count({ where: { ownerId: user.id } }),
    db.item.count({ where: { ...itemsReadableBy(user.id), retiredAt: null } }),
    db.reviewLog.count({ where: { userId: user.id, context: "solo" } }),
    listExams(user.id, { includePast: false }, pageExamDeps()),
    loadActivity(db, user.id, settings.timeZone, now),
    listDuels(duelDeps(), user.id),
  ]);
  const nextExam = exams[0];
  const [minBudget, maxBudget] = DEFAULT_QUEUE.budgetBoundsSec;
  const minutes = Math.round(settings.budgetSec / 60);
  const firstName = user.name.trim().split(/\s+/)[0];
  const today = new Intl.DateTimeFormat("en-US", {
    weekday: "long",
    month: "long",
    day: "numeric",
    timeZone: settings.timeZone,
  }).format(now);
  const noteDate = new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    timeZone: settings.timeZone,
  });
  const planned = activity.planned ?? 0;
  const done = Math.min(activity.todayCount, planned || activity.todayCount);
  const finished = planned > 0 && activity.todayCount >= planned;
  const newcomer = questions === 0 || reviews === 0;
  const weekTotal = activity.days.slice(-7).reduce((sum, day) => sum + day.count, 0);

  return (
    <>
      <PageHeader
        title={`${greeting(now, settings.timeZone)}${firstName ? `, ${firstName}` : ""}.`}
        description={today}
        action={<ReviewBudget minutes={minutes} min={minBudget / 60} max={maxBudget / 60} />}
      />

      <Panel aria-labelledby="plan-heading">
        <PanelBody className="flex flex-col gap-6 p-5 sm:p-7">
          <div className="flex flex-wrap items-end justify-between gap-x-10 gap-y-5">
            <div className="flex max-w-xl flex-col gap-2">
              <p className="text-muted-foreground text-sm">
                Today&apos;s plan · {minutes} min a day
              </p>
              <h2 id="plan-heading" className="text-2xl font-semibold text-balance sm:text-3xl">
                {questions === 0
                  ? "Turn your notes into memory."
                  : finished
                    ? "Plan done. Nicely remembered."
                    : planned > 0
                      ? `${planned - done} ${planned - done === 1 ? "question" : "questions"} to keep fresh today.`
                      : "Your questions are ready when you are."}
              </h2>
              <p className="text-muted-foreground text-sm text-pretty">
                {questions === 0
                  ? "Write a note, generate practice questions, and Retently schedules each one just before you'd forget it."
                  : "Each question comes back right before you'd forget it. Say how sure you are first, so we can catch what you're confidently wrong about."}
              </p>
            </div>
            <Link
              href={questions > 0 ? "/review" : "/notes"}
              className={buttonVariants({ size: "lg" })}
            >
              {questions === 0
                ? "Write your first note"
                : finished
                  ? "Study more"
                  : "Start today’s review"}
              <ArrowRight aria-hidden />
            </Link>
          </div>
          {planned > 0 && (
            <div className="flex flex-col gap-2">
              <SegmentedProgress done={done} planned={planned} label="Questions done today" />
              <p className="text-muted-foreground text-[0.8125rem]">
                {done} of {planned} today
              </p>
            </div>
          )}
        </PanelBody>
      </Panel>

      <DuelsWaiting duels={duels.your_turn} />

      <Stats label="Study totals">
        <Stat label="Day streak" value={activity.streak} />
        <Stat label="Answers this week" value={weekTotal} />
        <Stat label="Questions" value={questions} />
        <Stat label="Notes" value={notesCount} />
      </Stats>

      {newcomer && (
        <GettingStarted
          steps={[
            {
              done: notesCount > 0,
              label: "Write a note",
              href: "/notes",
              hint: "A few paragraphs from what you're studying.",
            },
            {
              done: questions > 0,
              label: "Generate questions",
              href: "/notes",
              hint: "One tap turns a note into practice questions.",
            },
            {
              done: reviews > 0,
              label: "Do your first review",
              href: "/review",
              hint: "Say how sure you are, then answer.",
            },
            {
              done: exams.length > 0,
              label: "Set an exam date",
              href: "/exams/new",
              hint: "See how much to review each day.",
            },
          ]}
        />
      )}

      <Panel aria-labelledby="activity-heading">
        <PanelHead id="activity-heading" title="Your study year">
          <span className="text-muted-foreground text-[0.8125rem]">
            {activity.streak} {activity.streak === 1 ? "day" : "days"} in a row
          </span>
        </PanelHead>
        <PanelBody className="p-4 sm:p-5">
          <ActivityHeatmap days={activity.days} />
        </PanelBody>
      </Panel>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Panel aria-labelledby="notes-heading">
          <PanelHead id="notes-heading" title="Recent notes">
            <PanelLink href="/notes">All notes</PanelLink>
          </PanelHead>
          <PanelBody>
            {notes.length ? (
              <ul className="divide-y">
                {notes.map((note) => (
                  <li key={note.id}>
                    <RowLink href={`/notes/${note.id}`}>
                      <span className="min-w-0 flex-1 truncate font-medium">{note.title}</span>
                      <span className="text-muted-foreground shrink-0">
                        {noteDate.format(note.updatedAt)}
                      </span>
                    </RowLink>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-muted-foreground p-4 text-sm">
                Your recent notes will appear here.
              </p>
            )}
          </PanelBody>
        </Panel>

        <Panel aria-labelledby="exam-heading">
          <PanelHead id="exam-heading" title="Next exam">
            <PanelLink href="/exams">All exams</PanelLink>
          </PanelHead>
          <PanelBody>
            {nextExam ? (
              <RowLink href={`/exams/${nextExam.id}`}>
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="font-medium">{examDateLabel(nextExam.exam_date)}</span>
                  <span className="text-muted-foreground">
                    {nextExam.scope.length} {nextExam.scope.length === 1 ? "note" : "notes"} ·
                    target {Math.round(100 * nextExam.target_retention)}%
                  </span>
                </span>
                <span className="text-muted-foreground shrink-0">
                  {daysLeftLabel(nextExam.days_left)}
                </span>
              </RowLink>
            ) : (
              <div className="flex flex-col items-start gap-3 p-4">
                <p className="text-muted-foreground text-sm">
                  Set a date to see how many reviews a day you&apos;ll need.
                </p>
                <Link
                  href="/exams/new"
                  className={buttonVariants({ variant: "outline", size: "sm" })}
                >
                  Plan for an exam
                </Link>
              </div>
            )}
          </PanelBody>
        </Panel>
      </div>
    </>
  );
}

/** Duels that wait for the student. Nothing at all when there are none. */
function DuelsWaiting({ duels }: { duels: DuelSummary[] }) {
  const shown = duels.slice(0, 3);
  return (
    <>
      <RefreshOnDuelUpdates />
      {shown.length > 0 && (
        <Panel aria-labelledby="duels-heading">
          <PanelHead id="duels-heading" title="Your turn to duel">
            <PanelLink href="/duels">All duels</PanelLink>
          </PanelHead>
          <PanelBody>
            <ul className="divide-y">
              {shown.map((duel) => (
                <li key={duel.id}>
                  <RowLink href={`/duels/${duel.id}`}>
                    <span className="flex min-w-0 flex-1 flex-wrap items-center justify-between gap-x-4 gap-y-0.5">
                      <span className="min-w-0 truncate font-medium">
                        {duel.topic}
                        {duel.opponent && ` vs ${duel.opponent}`}
                      </span>
                      <span className="text-muted-foreground">{summaryLine(duel)}</span>
                    </span>
                  </RowLink>
                </li>
              ))}
            </ul>
          </PanelBody>
        </Panel>
      )}
    </>
  );
}

/** The first four steps, until the student has done a first review. */
function GettingStarted({
  steps,
}: {
  steps: { done: boolean; label: string; href: string; hint: string }[];
}) {
  const count = steps.filter((step) => step.done).length;
  return (
    <Panel aria-labelledby="start-heading">
      <PanelHead id="start-heading" title="Get started">
        <span className="text-muted-foreground text-[0.8125rem]">
          {count} of {steps.length} done
        </span>
      </PanelHead>
      <PanelBody>
        <ol className="divide-y">
          {steps.map((step, index) => (
            <li key={step.label}>
              <RowLink href={step.href}>
                <span
                  className={cn(
                    "grid size-6 shrink-0 place-items-center rounded-full text-xs font-medium",
                    step.done
                      ? "bg-solid text-background"
                      : "border-input text-muted-foreground border",
                  )}
                >
                  {step.done ? <Check aria-hidden className="size-3.5" /> : index + 1}
                </span>
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className={cn("font-medium", step.done && "text-muted-foreground")}>
                    {step.label}
                    {step.done && <span className="sr-only"> (done)</span>}
                  </span>
                  <span className="text-muted-foreground">{step.hint}</span>
                </span>
              </RowLink>
            </li>
          ))}
        </ol>
      </PanelBody>
    </Panel>
  );
}
