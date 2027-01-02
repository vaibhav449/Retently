import { userTimeZone } from "@repo/revision";
import {
  ArrowRight,
  BookOpen,
  CircleAlert,
  CircleHelp,
  Flame,
  RotateCcw,
  Target,
} from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { AppHeader } from "@/components/app-header";
import { Loading, PageHeader, PageShell } from "@/components/page";
import { ProgressRing } from "@/components/progress-ring";
import { ActivityHeatmap } from "@/components/react-bits/stats-22";
import { buttonVariants } from "@/components/ui/button";
import { loadActivity } from "@/lib/activity";
import { getDb } from "@/lib/db";
import { loadProgress } from "@/lib/progress";
import { hue } from "@/lib/sections";
import { requireUser } from "@/lib/session";
import { cn } from "@/lib/utils";
import { ExplainFromNotes } from "@/components/explain-from-notes";

export const metadata: Metadata = { title: "Progress · Retently" };

type Progress = Awaited<ReturnType<typeof loadProgress>>;

const BANDS = {
  solid: { label: "Solid", color: "var(--solid)" },
  steady: { label: "Steady", color: "var(--steady)" },
  fading: { label: "Fading", color: "var(--fading)" },
};

/** Confidence levels in their colours, by the label `loadProgress` gives them. */
const CONFIDENCE_HUE: Record<string, string> = {
  Sure: "var(--sure)",
  "Think so": "var(--think)",
  "No idea": "var(--unsure)",
};

export default function ProgressPage() {
  return (
    <>
      <AppHeader />
      <PageShell width="wide">
        <PageHeader
          section="progress"
          title="Study progress"
          description="See what’s sticking, what’s fading, and where confidence gets ahead of recall."
          action={
            <Link
              href="/review"
              className={cn(
                buttonVariants({ size: "lg" }),
                "bg-review hover:bg-review/90 text-white dark:text-[#0b0d17]",
              )}
            >
              <RotateCcw aria-hidden /> Daily review
            </Link>
          }
        />
        <Suspense fallback={<Loading>Reading your review history…</Loading>}>
          <ProgressPanels />
        </Suspense>
      </PageShell>
    </>
  );
}

async function ProgressPanels() {
  const user = await requireUser();
  const db = getDb();
  const now = new Date();
  const timeZone = await userTimeZone(db, user.id);
  const [data, activity] = await Promise.all([
    loadProgress(db, user.id, now),
    loadActivity(db, user.id, timeZone, now),
  ]);
  const date = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", timeZone });
  const accuracy = data.totalReviews
    ? Math.round((100 * data.correctReviews) / data.totalReviews)
    : null;

  return (
    <>
      <dl className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        <Metric
          icon={RotateCcw}
          color="var(--review)"
          label="Answers · 90 days"
          value={data.totalReviews}
        />
        <Metric
          icon={Target}
          color="var(--solid)"
          label="Accuracy · 90 days"
          value={accuracy === null ? "—" : `${accuracy}%`}
        />
        <Metric icon={Flame} color="var(--exams)" label="Day streak" value={activity.streak} />
        <Metric
          icon={CircleAlert}
          color="var(--misconception)"
          label="Open misconceptions"
          value={data.misconceptionCount}
          href="#misconceptions"
        />
      </dl>

      <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-[1fr_1.15fr]">
        <section aria-labelledby="calibration" className="study-panel flex flex-col gap-1">
          <h2 id="calibration" className="font-display text-xl font-bold">
            Confidence vs. accuracy
          </h2>
          <p className="text-muted-foreground text-sm">
            How often you were right at each confidence level, against where you should be.
          </p>
          <Calibration buckets={data.calibration} />
        </section>

        <section aria-labelledby="mastery" className="study-panel flex flex-col gap-1">
          <h2 id="mastery" className="font-display text-xl font-bold">
            Topic mastery
          </h2>
          <p className="text-muted-foreground text-sm">
            Estimated recall today for the questions you&apos;ve reviewed, by note.
          </p>
          <Mastery topics={data.topics} />
        </section>
      </div>

      <section aria-labelledby="year" className="study-panel flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 id="year" className="font-display text-xl font-bold">
            Your study year
          </h2>
          <span className="hue-chip" style={hue("var(--progress)")}>
            {activity.days.filter((day) => day.count > 0).length} study days
          </span>
        </div>
        <ActivityHeatmap days={activity.days} />
      </section>

      <section aria-labelledby="misconceptions" className="study-panel flex flex-col gap-1">
        <h2
          id="misconceptions"
          className="font-display scroll-mt-32 text-xl font-bold"
          tabIndex={-1}
        >
          Misconceptions
        </h2>
        <p className="text-muted-foreground text-sm">
          Questions you marked Sure and got wrong. These come back early for another look.
        </p>
        {data.misconceptions.length ? (
          <ul className="mt-3 grid gap-3 sm:grid-cols-2">
            {data.misconceptions.map(({ itemId, item, misconceptionUntil }) => {
              const { source } = item.sourceChunk;
              return (
                <li
                  key={itemId}
                  className="bg-misconception/6 border-misconception/25 relative overflow-hidden rounded-2xl border p-4 pl-5"
                >
                  <span aria-hidden className="bg-misconception absolute inset-y-0 left-0 w-1" />
                  <p className="text-misconception text-xs font-semibold">
                    {misconceptionUntil && misconceptionUntil > now
                      ? `Retest from ${date.format(misconceptionUntil)}`
                      : "Due for a retest"}
                  </p>
                  <h3 className="my-2 text-sm leading-relaxed font-semibold">{item.prompt}</h3>
                  <details className="text-sm">
                    <summary className="text-misconception cursor-pointer font-medium">
                      Show correct answer
                    </summary>
                    <p className="mt-2 leading-relaxed">{item.answer}</p>
                  </details>
                  <div className="mt-3">
                    <ExplainFromNotes itemId={itemId} />
                  </div>
                  {source.document && (
                    <Link
                      href={`/notes/${source.document.id}`}
                      className="text-notes mt-3 inline-flex items-center gap-1 text-xs font-semibold hover:underline"
                    >
                      <BookOpen aria-hidden className="size-3 shrink-0" />
                      {source.document.title}
                      <ArrowRight aria-hidden className="size-3 shrink-0" />
                    </Link>
                  )}
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="text-muted-foreground bg-muted/60 mt-3 flex gap-2 rounded-xl p-4 text-sm">
            <CircleHelp aria-hidden className="size-4 shrink-0" /> No open misconceptions.
          </p>
        )}
        {data.misconceptionCount > data.misconceptions.length && (
          <p className="text-muted-foreground mt-3 text-xs">
            Showing the {data.misconceptions.length} most recent of {data.misconceptionCount}.
          </p>
        )}
      </section>
    </>
  );
}

function Metric({
  icon: Icon,
  color,
  label,
  value,
  href,
}: {
  icon: typeof RotateCcw;
  color: string;
  label: string;
  value: number | string;
  href?: string;
}) {
  return (
    <div className="study-panel relative flex items-center gap-3.5 overflow-hidden p-4 sm:p-5">
      <span aria-hidden className="absolute inset-y-0 left-0 w-1" style={{ background: color }} />
      <span className="study-icon size-11" style={hue(color)}>
        <Icon aria-hidden className="size-5" />
      </span>
      <div className="flex flex-col-reverse">
        <dt className="text-muted-foreground mt-1 text-xs font-medium sm:text-sm">
          {href ? (
            <a
              href={href}
              className="after:absolute after:inset-0 hover:underline focus-visible:after:outline-2"
            >
              {label}
            </a>
          ) : (
            label
          )}
        </dt>
        <dd className="font-display text-3xl leading-none font-bold tabular-nums">{value}</dd>
      </div>
    </div>
  );
}

/**
 * Calibration as bullet charts (adapted from React Bits Pro `analytics-15`, bullet charts with
 * targets): the bar is how often you were right, the mark is where that confidence should be.
 */
function Calibration({ buckets }: { buckets: Progress["calibration"] }) {
  if (buckets.every((bucket) => bucket.accuracy === null)) {
    return (
      <p className="text-muted-foreground mt-4 rounded-xl border border-dashed p-4 text-sm">
        Complete a review to see how your confidence compares with your accuracy.
      </p>
    );
  }

  return (
    <figure className="mt-4 flex flex-col gap-5">
      <ul className="flex flex-col gap-5">
        {buckets.map(({ label, nominal, accuracy, total }) => {
          const color = CONFIDENCE_HUE[label] ?? "var(--primary)";
          const gap = accuracy === null ? null : accuracy - nominal;
          const verdict =
            gap === null
              ? "No answers yet"
              : total < 10
                ? "Too few answers to judge"
                : gap < -8
                  ? `Over-confident by ${-gap} points`
                  : gap > 8
                    ? `Under-confident by ${gap} points`
                    : "Well calibrated";
          return (
            <li key={label} className="flex flex-col gap-2">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <span className="hue-chip" style={hue(color)}>
                  {label}
                </span>
                <span className="text-muted-foreground text-xs">
                  {accuracy === null ? "—" : `${accuracy}% right`} · {total}{" "}
                  {total === 1 ? "answer" : "answers"}
                </span>
              </div>
              <div className="relative h-4" aria-hidden>
                {/* Qualitative bands: poor, fair, good. */}
                <div className="bg-muted absolute inset-0 flex overflow-hidden rounded-md">
                  <span className="w-1/2 bg-foreground/[0.03]" />
                  <span className="w-1/4 bg-foreground/[0.06]" />
                  <span className="w-1/4 bg-foreground/[0.09]" />
                </div>
                <div
                  className={cn(
                    "absolute inset-y-1 left-0 rounded-sm transition-[width] duration-700",
                    total < 10 && "opacity-50",
                  )}
                  style={{ width: `${accuracy ?? 0}%`, background: color }}
                />
                <span
                  className="bg-foreground absolute -inset-y-1 w-[3px] rounded-full"
                  style={{ left: `calc(${nominal}% - 1.5px)` }}
                />
              </div>
              <p
                className={cn(
                  "text-xs font-medium",
                  verdict.startsWith("Over")
                    ? "text-misconception"
                    : verdict === "Well calibrated"
                      ? "text-solid"
                      : "text-muted-foreground",
                )}
              >
                {verdict}
                <span className="sr-only">; target {nominal}%</span>
              </p>
            </li>
          );
        })}
      </ul>
      <figcaption className="text-muted-foreground border-t pt-3 text-xs leading-relaxed">
        The dark mark is the target for each level: 25% for No idea, 60% for Think so, 90% for Sure.
        Faded bars have fewer than 10 answers.
      </figcaption>
    </figure>
  );
}

/**
 * One progress ring per note, in its memory-state colour (adapted from React Bits Pro
 * `dashboard-8`, module board with progress rings). Weakest first.
 */
function Mastery({ topics }: { topics: Progress["topics"] }) {
  if (!topics.length) {
    return (
      <div className="text-muted-foreground mt-4 flex gap-3 rounded-xl border border-dashed p-4 text-sm">
        <BookOpen aria-hidden className="text-notes size-5 shrink-0" />
        Generate questions from a note to start tracking this.
      </div>
    );
  }
  return (
    <ul className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
      {topics.map((topic) => {
        const { mastery } = topic;
        const band =
          mastery === null
            ? null
            : mastery >= 90
              ? BANDS.solid
              : mastery < 75
                ? BANDS.fading
                : BANDS.steady;
        const body = (
          <>
            <ProgressRing
              value={(mastery ?? 0) / 100}
              size={64}
              stroke={7}
              color={band?.color ?? "var(--muted-foreground)"}
              label={band ? `${mastery}% estimated recall` : "Not reviewed yet"}
            >
              <span className="text-xs font-bold tabular-nums">
                {mastery === null ? "—" : `${mastery}%`}
              </span>
            </ProgressRing>
            <span className="flex min-w-0 flex-col gap-1">
              <span className="truncate text-sm font-semibold">{topic.label}</span>
              {band ? (
                <span className="hue-chip self-start" style={hue(band.color)}>
                  {band.label}
                </span>
              ) : (
                <span className="text-muted-foreground text-xs">Not reviewed yet</span>
              )}
              <span className="text-muted-foreground text-xs">
                {topic.seen} of {topic.total} reviewed
              </span>
            </span>
          </>
        );
        return (
          <li key={topic.id}>
            {topic.noteId ? (
              <Link
                href={`/notes/${topic.noteId}`}
                className="hover:bg-muted/50 flex items-center gap-3 rounded-2xl border p-3 transition-colors"
              >
                {body}
              </Link>
            ) : (
              <div className="flex items-center gap-3 rounded-2xl border p-3">{body}</div>
            )}
          </li>
        );
      })}
    </ul>
  );
}
