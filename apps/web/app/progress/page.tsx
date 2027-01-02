import { userTimeZone } from "@repo/revision";
import { Check, TriangleAlert } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { ActivityHeatmap } from "@/components/activity-heatmap";
import { AppShell } from "@/components/app-shell";
import { ExplainFromNotes } from "@/components/explain-from-notes";
import { Loading, PageHeader, PageShell } from "@/components/page";
import {
  Disclosure,
  Panel,
  PanelBody,
  PanelFoot,
  PanelHead,
  PanelLink,
  Stat,
  StateLabel,
  Stats,
} from "@/components/panel";
import { ConfidenceMark } from "@/components/question";
import { buttonVariants } from "@/components/ui/button";
import { loadActivity } from "@/lib/activity";
import { getDb } from "@/lib/db";
import { loadProgress } from "@/lib/progress";
import { requireUser } from "@/lib/session";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Progress · Retently" };

type Progress = Awaited<ReturnType<typeof loadProgress>>;

export default function ProgressPage() {
  return (
    <AppShell section="progress">
      <PageShell width="wide">
        <PageHeader
          title="Study progress"
          description="See what’s sticking, what’s fading, and where confidence gets ahead of recall."
          action={
            <Link href="/review" className={buttonVariants()}>
              Daily review
            </Link>
          }
        />
        <Suspense fallback={<Loading>Reading your review history…</Loading>}>
          <ProgressPanels />
        </Suspense>
      </PageShell>
    </AppShell>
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

  const studyDays = activity.days.filter((day) => day.count > 0).length;
  return (
    <>
      <Stats label="Totals">
        <Stat label="Answers · 90 days" value={data.totalReviews} />
        <Stat label="Accuracy · 90 days" value={accuracy === null ? "—" : `${accuracy}%`} />
        <Stat label="Day streak" value={activity.streak} />
        <Stat label="Open misconceptions" value={data.misconceptionCount} href="#misconceptions" />
      </Stats>

      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-2">
        <Panel aria-labelledby="calibration">
          <PanelHead
            id="calibration"
            title="Confidence vs. accuracy"
            description="How often you were right at each confidence level, against where you should be."
          />
          <Calibration buckets={data.calibration} />
        </Panel>

        <Panel aria-labelledby="mastery">
          <PanelHead
            id="mastery"
            title="Topic mastery"
            description="Estimated recall today for the questions you've reviewed, by note."
          />
          <PanelBody>
            <Mastery topics={data.topics} />
          </PanelBody>
        </Panel>
      </div>

      <Panel aria-labelledby="year">
        <PanelHead id="year" title="Your study year">
          <span className="text-muted-foreground text-[0.8125rem]">
            {studyDays} {studyDays === 1 ? "study day" : "study days"}
          </span>
        </PanelHead>
        <PanelBody className="p-4 sm:p-5">
          <ActivityHeatmap days={activity.days} />
        </PanelBody>
      </Panel>

      <Panel aria-labelledby="misconceptions">
        <PanelHead
          id="misconceptions"
          tabIndex={-1}
          title="Misconceptions"
          description="Questions you marked Sure and got wrong. These come back early for another look."
        />
        <PanelBody>
          {data.misconceptions.length ? (
            <ul className="divide-y">
              {data.misconceptions.map(({ itemId, item, misconceptionUntil }) => {
                const { source } = item.sourceChunk;
                return (
                  <li key={itemId} className="flex flex-col gap-3 p-4 text-sm sm:p-5">
                    <div className="text-muted-foreground flex flex-wrap items-center justify-between gap-x-4 gap-y-1 text-[0.8125rem]">
                      <StateLabel state="misconception">
                        {misconceptionUntil && misconceptionUntil > now
                          ? `Retest from ${date.format(misconceptionUntil)}`
                          : "Due for a retest"}
                      </StateLabel>
                      {source.document && (
                        <PanelLink href={`/notes/${source.document.id}`}>
                          {source.document.title}
                        </PanelLink>
                      )}
                    </div>
                    <h3 className="max-w-3xl text-base leading-snug font-medium">{item.prompt}</h3>
                    <Disclosure label="Show correct answer" className="max-w-3xl font-medium">
                      <p className="mt-2 leading-relaxed font-normal">{item.answer}</p>
                    </Disclosure>
                    <ExplainFromNotes itemId={itemId} />
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="text-muted-foreground p-4 text-sm sm:p-5">No open misconceptions.</p>
          )}
        </PanelBody>
        {data.misconceptionCount > data.misconceptions.length && (
          <PanelFoot>
            Showing the {data.misconceptions.length} most recent of {data.misconceptionCount}.
          </PanelFoot>
        )}
      </Panel>
    </>
  );
}

const CONFIDENCE = { "No idea": "no_idea", "Think so": "think_so", Sure: "sure" } as const;

/** Below this many answers a share says little. */
const ENOUGH = 10;

/** One bar per confidence level: how often it was right, against the mark where it should be. */
function Calibration({ buckets }: { buckets: Progress["calibration"] }) {
  if (buckets.every((bucket) => bucket.accuracy === null)) {
    return (
      <PanelBody className="text-muted-foreground p-4 text-sm">
        Complete a review to see how your confidence compares with your accuracy.
      </PanelBody>
    );
  }

  return (
    <>
      <PanelBody>
        <ul className="divide-y">
          {buckets.map(({ label, nominal, accuracy, total }) => {
            const gap = accuracy === null || total < ENOUGH ? null : accuracy - nominal;
            return (
              <li key={label} className="flex flex-col gap-2.5 p-4 text-sm">
                <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
                  <span className="flex items-center gap-2 font-medium">
                    <ConfidenceMark confidence={CONFIDENCE[label]} />
                    {label}
                  </span>
                  <span className="text-muted-foreground">
                    {accuracy === null ? "—" : `${accuracy}% right`} · {total}{" "}
                    {total === 1 ? "answer" : "answers"}
                  </span>
                </div>
                <div aria-hidden className="bg-foreground/8 relative h-2 rounded-full">
                  <div
                    className={cn(
                      "absolute inset-y-0 start-0 rounded-full",
                      total < ENOUGH ? "bg-foreground/35" : "bg-foreground/85",
                    )}
                    style={{ width: `${accuracy ?? 0}%` }}
                  />
                  <span
                    className="bg-foreground outline-background absolute -inset-y-1.5 w-0.5 -translate-x-1/2 rounded-full outline-2"
                    style={{ insetInlineStart: `${nominal}%` }}
                  />
                </div>
                <p className="text-muted-foreground flex items-center gap-1.5 text-[0.8125rem]">
                  {gap !== null && gap < -8 && (
                    <TriangleAlert aria-hidden className="text-misconception size-3.5" />
                  )}
                  {gap !== null && Math.abs(gap) <= 8 && (
                    <Check aria-hidden className="text-solid size-3.5" />
                  )}
                  {accuracy === null
                    ? "No answers yet"
                    : gap === null
                      ? "Too few answers to judge"
                      : gap < -8
                        ? `Over-confident by ${-gap} points`
                        : gap > 8
                          ? `Under-confident by ${gap} points`
                          : "Well calibrated"}
                  <span className="sr-only">; target {nominal}%</span>
                </p>
              </li>
            );
          })}
        </ul>
      </PanelBody>
      <PanelFoot>
        The upright mark is the target: 25% for No idea, 60% for Think so, 90% for Sure. Pale bars
        have fewer than {ENOUGH} answers.
      </PanelFoot>
    </>
  );
}

const BANDS = { solid: "Solid", steady: "Steady", fading: "Fading" };

/** One bar per note in the colour of its memory state. Weakest first. */
function Mastery({ topics }: { topics: Progress["topics"] }) {
  if (!topics.length) {
    return (
      <p className="text-muted-foreground p-4 text-sm">
        Generate questions from a note to start tracking this.
      </p>
    );
  }
  return (
    <ul className="divide-y">
      {topics.map((topic) => {
        const { mastery } = topic;
        const state =
          mastery === null ? "fresh" : mastery >= 90 ? "solid" : mastery < 75 ? "fading" : "steady";
        const body = (
          <>
            <span className="flex items-baseline justify-between gap-4">
              <span className="min-w-0 truncate font-medium">{topic.label}</span>
              <span className="tabular-nums">{mastery === null ? "—" : `${mastery}%`}</span>
            </span>
            <span aria-hidden className="bg-foreground/8 h-1.5 overflow-hidden rounded-full">
              <span
                className="block h-full rounded-full"
                style={{ width: `${mastery ?? 0}%`, background: `var(--${state})` }}
              />
            </span>
            <span className="text-muted-foreground flex justify-between gap-4 text-[0.8125rem]">
              <StateLabel state={state}>
                {state === "fresh" ? "Not reviewed yet" : BANDS[state]}
              </StateLabel>
              <span>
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
                className="hover:bg-accent flex flex-col gap-2 p-4 text-sm transition-colors focus-visible:outline-offset-[-2px]"
              >
                {body}
              </Link>
            ) : (
              <div className="flex flex-col gap-2 p-4 text-sm">{body}</div>
            )}
          </li>
        );
      })}
    </ul>
  );
}
