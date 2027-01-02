import type { DuelSummary } from "@repo/contracts";
import { itemsReadableBy } from "@repo/db";
import { listDuels } from "@repo/duels";
import { DEFAULT_QUEUE, listExams, userRevisionSettings } from "@repo/revision";
import {
  ArrowRight,
  BookOpen,
  CalendarClock,
  Check,
  Clock3,
  Flame,
  Layers3,
  NotebookPen,
  RotateCcw,
  Sparkles,
  Swords,
} from "lucide-react";
import Link from "next/link";
import { Suspense } from "react";
import { AppHeader } from "@/components/app-header";
import { Loading, PageShell } from "@/components/page";
import { ProgressRing } from "@/components/progress-ring";
import { ActivityHeatmap } from "@/components/react-bits/stats-22";
import StaggeredText from "@/components/react-bits/staggered-text";
import { ReviewBudget } from "@/components/review-budget";
import { loadActivity } from "@/lib/activity";
import { coverHue } from "@/lib/cover";
import { getDb } from "@/lib/db";
import { duelDeps } from "@/lib/duels";
import { pageExamDeps } from "@/lib/exams";
import { hue } from "@/lib/sections";
import { requireUser } from "@/lib/session";
import { cn } from "@/lib/utils";
import { RefreshOnDuelUpdates } from "./duels/refresh-on-updates";
import { summaryLine } from "./duels/text";
import { daysLeftLabel, examDateLabel } from "./exams/format";

export default function Home() {
  return (
    <>
      <AppHeader />
      <PageShell width="wide">
        <Suspense fallback={<Loading>Opening your study desk…</Loading>}>
          <Dashboard />
        </Suspense>
      </PageShell>
    </>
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
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex flex-col gap-2">
          <p className="text-muted-foreground text-sm font-medium">{today}</p>
          <StaggeredText
            as="h1"
            text={`${greeting(now, settings.timeZone)}${firstName ? `, ${firstName}` : ""}.`}
            segmentBy="words"
            delay={70}
            duration={0.6}
            blur
            className="font-display text-4xl leading-[1.02] font-bold tracking-tight sm:text-5xl"
          />
        </div>
        <ReviewBudget minutes={minutes} min={minBudget / 60} max={maxBudget / 60} />
      </header>

      <section
        aria-labelledby="plan-heading"
        className="mesh-hero grid items-center gap-8 rounded-[1.75rem] p-6 shadow-[0_24px_60px_-28px_#4338ca] sm:p-10 md:grid-cols-[1fr_auto]"
      >
        <div className="flex max-w-xl flex-col items-start gap-5">
          <span className="eyebrow flex items-center gap-2 rounded-full bg-white/12 px-3 py-1 text-white/90 ring-1 ring-white/20">
            <Sparkles aria-hidden className="size-3.5 text-[#fde68a]" />
            Today&apos;s plan
          </span>
          <h2
            id="plan-heading"
            className="font-display text-[clamp(2.2rem,4.4vw,3.6rem)] leading-[1] font-bold tracking-tight"
          >
            {questions === 0
              ? "Turn your notes into memory."
              : finished
                ? "Plan done. Nicely remembered."
                : planned > 0
                  ? `${planned - done} ${planned - done === 1 ? "question" : "questions"} to keep fresh today.`
                  : "Your questions are ready when you are."}
          </h2>
          <p className="max-w-md text-sm leading-relaxed text-white/80 sm:text-base">
            {questions === 0
              ? "Write a note, generate practice questions, and Retently schedules each one just before you'd forget it."
              : "Each question comes back right before you'd forget it. Say how sure you are first, so we can catch what you're confidently wrong about."}
          </p>
          <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
            <Link
              href={questions > 0 ? "/review" : "/notes"}
              className="inline-flex h-11 items-center gap-2 rounded-xl bg-white px-5 text-sm font-semibold text-[#312e81] shadow-lg transition-transform hover:-translate-y-0.5 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-white"
            >
              {questions === 0
                ? "Write your first note"
                : finished
                  ? "Study more"
                  : "Start today’s review"}
              <ArrowRight aria-hidden className="size-4" />
            </Link>
            <span className="inline-flex items-center gap-2 text-sm font-medium text-white/85">
              <Clock3 aria-hidden className="size-4" />
              {minutes} min a day
            </span>
          </div>
        </div>
        {questions > 0 && (
          <div className="flex justify-center rounded-3xl bg-white/10 p-5 ring-1 ring-white/15 backdrop-blur">
            <ProgressRing
              value={planned > 0 ? done / planned : 0}
              size={168}
              stroke={14}
              color="#fde68a"
              track="rgb(255 255 255 / 16%)"
              label={`${done} of ${planned} questions done today`}
            >
              <span>
                <span className="font-display block text-5xl leading-none font-bold tabular-nums">
                  {done}
                </span>
                <span className="mt-1 block text-xs font-medium text-white/75">
                  of {planned || "—"} today
                </span>
              </span>
            </ProgressRing>
          </div>
        )}
      </section>

      <DuelsWaiting duels={duels.your_turn} />

      <section aria-label="Study totals" className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        <Stat icon={Flame} color="var(--exams)" label="Day streak" value={activity.streak} />
        <Stat icon={RotateCcw} color="var(--review)" label="Answers this week" value={weekTotal} />
        <Stat icon={Layers3} color="var(--today)" label="Questions" value={questions} />
        <Stat icon={BookOpen} color="var(--notes)" label="Notes" value={notesCount} />
      </section>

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

      <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-[1.55fr_1fr]">
        {/* min-w-0: the year scrolls inside its panel instead of widening the page on a phone. */}
        <section
          className="study-panel flex min-w-0 flex-col gap-4"
          aria-labelledby="activity-heading"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-3">
              <span className="study-icon" style={hue("var(--progress)")}>
                <Flame aria-hidden className="size-4.5" />
              </span>
              <h2 id="activity-heading" className="font-display text-xl font-bold">
                Your study year
              </h2>
            </div>
            <span className="hue-chip" style={hue("var(--progress)")}>
              {activity.streak} {activity.streak === 1 ? "day" : "days"} in a row
            </span>
          </div>
          <ActivityHeatmap days={activity.days} />
        </section>

        <div className="grid grid-cols-1 gap-4">
          <section className="study-panel flex flex-col gap-3" aria-labelledby="exam-heading">
            <div className="flex items-center gap-3">
              <span className="study-icon" style={hue("var(--exams)")}>
                <CalendarClock aria-hidden className="size-4.5" />
              </span>
              <h2 id="exam-heading" className="font-display text-xl font-bold">
                Next exam
              </h2>
            </div>
            {nextExam ? (
              <div className="flex items-end justify-between gap-3">
                <div>
                  <p className="font-display text-2xl font-bold">
                    {examDateLabel(nextExam.exam_date)}
                  </p>
                  <p className="text-muted-foreground text-sm">
                    {nextExam.scope.length} {nextExam.scope.length === 1 ? "note" : "notes"} ·
                    target {Math.round(100 * nextExam.target_retention)}%
                  </p>
                </div>
                <span className="hue-chip" style={hue("var(--exams)")}>
                  {daysLeftLabel(nextExam.days_left)}
                </span>
              </div>
            ) : (
              <p className="text-muted-foreground text-sm">
                Set a date to see how many reviews a day you&apos;ll need.
              </p>
            )}
            <Link
              href={nextExam ? `/exams/${nextExam.id}` : "/exams/new"}
              className="text-(--hue) inline-flex items-center gap-1 text-sm font-semibold hover:underline"
              style={hue("var(--exams)")}
            >
              {nextExam ? "See the forecast" : "Plan for an exam"}
              <ArrowRight aria-hidden className="size-3.5" />
            </Link>
          </section>

          <section className="study-panel flex flex-col gap-2" aria-labelledby="notes-heading">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <span className="study-icon" style={hue("var(--notes)")}>
                  <NotebookPen aria-hidden className="size-4.5" />
                </span>
                <h2 id="notes-heading" className="font-display text-xl font-bold">
                  Recent notes
                </h2>
              </div>
              <Link
                className="text-(--hue) text-sm font-semibold hover:underline"
                style={hue("var(--notes)")}
                href="/notes"
              >
                All notes
              </Link>
            </div>
            {notes.length ? (
              <ul className="divide-y">
                {notes.map((note) => (
                  <li key={note.id}>
                    <Link
                      href={`/notes/${note.id}`}
                      className="group flex items-center gap-3 py-2.5"
                    >
                      <span
                        aria-hidden
                        className="size-2.5 shrink-0 rounded-full"
                        style={{ background: coverHue(note.id) }}
                      />
                      <span className="min-w-0 flex-1 truncate text-sm font-semibold group-hover:underline">
                        {note.title}
                      </span>
                      <span className="text-muted-foreground shrink-0 text-xs">
                        {noteDate.format(note.updatedAt)}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-muted-foreground text-sm">Your recent notes will appear here.</p>
            )}
          </section>
        </div>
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
        <section className="study-panel flex flex-col gap-3" aria-labelledby="duels-heading">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <span className="study-icon" style={hue("var(--duels)")}>
                <Swords aria-hidden className="size-4.5" />
              </span>
              <h2 id="duels-heading" className="font-display text-xl font-bold">
                Your turn to duel
              </h2>
            </div>
            <Link
              className="text-(--hue) text-sm font-semibold hover:underline"
              style={hue("var(--duels)")}
              href="/duels"
            >
              All duels
            </Link>
          </div>
          <ul className="divide-y">
            {shown.map((duel) => (
              <li key={duel.id}>
                <Link
                  href={`/duels/${duel.id}`}
                  className="group flex flex-wrap items-center justify-between gap-x-3 gap-y-0.5 py-2.5 text-sm"
                >
                  <span className="min-w-0 truncate font-semibold group-hover:underline">
                    {duel.topic}
                    {duel.opponent && ` vs ${duel.opponent}`}
                  </span>
                  <span className="text-muted-foreground">{summaryLine(duel)}</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}

function Stat({
  icon: Icon,
  color,
  label,
  value,
}: {
  icon: typeof BookOpen;
  color: string;
  label: string;
  value: number;
}) {
  return (
    <div className="study-panel relative flex items-center gap-3.5 overflow-hidden p-4 sm:p-5">
      <span aria-hidden className="absolute inset-y-0 left-0 w-1" style={{ background: color }} />
      <span className="study-icon size-11" style={hue(color)}>
        <Icon aria-hidden className="size-5" />
      </span>
      <div>
        <p className="font-display text-3xl leading-none font-bold tabular-nums">{value}</p>
        <p className="text-muted-foreground mt-1 text-xs font-medium sm:text-sm">{label}</p>
      </div>
    </div>
  );
}

/**
 * A four-step getting-started checklist with progress (adapted from React Bits Pro
 * `onboarding-3`). Shown until the student has done a first review.
 */
function GettingStarted({
  steps,
}: {
  steps: { done: boolean; label: string; href: string; hint: string }[];
}) {
  const count = steps.filter((step) => step.done).length;
  return (
    <section className="study-panel flex flex-col gap-4" aria-labelledby="start-heading">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 id="start-heading" className="font-display text-xl font-bold">
            Get started
          </h2>
          <p className="text-muted-foreground text-sm">
            {count} of {steps.length} done
          </p>
        </div>
        <div aria-hidden className="bg-muted h-2 w-40 overflow-hidden rounded-full">
          <div
            className="brand-gradient h-full rounded-full transition-[width] duration-700"
            style={{ width: `${(100 * count) / steps.length}%` }}
          />
        </div>
      </div>
      <ol className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {steps.map((step, index) => (
          <li key={step.label}>
            <Link
              href={step.href}
              className={cn(
                "flex h-full gap-3 rounded-2xl border p-4 transition-colors",
                step.done
                  ? "bg-solid/8 border-solid/25"
                  : "hover:border-primary/40 hover:bg-secondary/50",
              )}
            >
              <span
                className={cn(
                  "grid size-7 shrink-0 place-items-center rounded-full text-xs font-bold",
                  step.done
                    ? "bg-solid text-white dark:text-[#0b0d17]"
                    : "bg-secondary text-secondary-foreground",
                )}
              >
                {step.done ? <Check aria-hidden className="size-4" /> : index + 1}
              </span>
              <span className="flex flex-col gap-0.5">
                <span
                  className={cn(
                    "text-sm font-semibold",
                    step.done && "text-muted-foreground line-through",
                  )}
                >
                  {step.label}
                </span>
                <span className="text-muted-foreground text-xs leading-relaxed">{step.hint}</span>
              </span>
            </Link>
          </li>
        ))}
      </ol>
    </section>
  );
}
