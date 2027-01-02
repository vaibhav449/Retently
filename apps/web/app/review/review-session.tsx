"use client";

import {
  type Confidence,
  type McqOption,
  type ReviewCategory,
  type ReviewItemView,
  type ReviewReason,
  type ReviewResult,
  type ReviewSessionView,
  reviewAnswerResponseSchema,
  reviewNextResponseSchema,
  reviewSessionViewSchema,
  type SessionProgress,
} from "@repo/contracts";
import { CircleCheck, CircleX, Inbox } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { type ComponentProps, useCallback, useEffect, useId, useRef, useState } from "react";
import { ExplainFromNotes } from "@/components/explain-from-notes";
import { Loading } from "@/components/page";
import { Empty, Panel, PanelBody } from "@/components/panel";
import { ConfidenceMark, type Mark, OptionButton, SegmentedProgress } from "@/components/question";
import { Quote } from "@/components/quote";
import { Button, buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

const CONFIDENCES: { value: Confidence; label: string; hint: string }[] = [
  { value: "sure", label: "Sure", hint: "I know this" },
  { value: "think_so", label: "Think so", hint: "Fairly confident" },
  { value: "no_idea", label: "No idea", hint: "A guess" },
];

const CATEGORY_LABELS: Record<ReviewCategory, string> = {
  new: "New",
  review: "Review",
  misconception: "Retest",
};

/** The memory state behind each category (packages/docs/ui-design.md). */
const CATEGORY_DOT: Record<ReviewCategory, string> = {
  new: "bg-fresh",
  review: "bg-fading",
  misconception: "bg-misconception",
};

/**
 * "Why am I seeing this?" by category (06-queue-ranker.md §10). The server sends the reason of
 * each question too (QD-13); its exam line replaces these when an upcoming exam ranked the
 * question highest (07 §4, EM-11).
 */
const WHY: Record<ReviewCategory, string> = {
  new: "A new question from your notes.",
  review: "Due for review today; your memory of this is fading.",
  misconception: "You were sure about this and got it wrong — let's check it again.",
};

/** Answers the server refused, by status (05-review-pipeline.md §8.2). Retrying would not help. */
const REFUSALS: Record<number, string> = {
  400: "This question can no longer be answered.",
  403: "You no longer have access to this question.",
  409: "You answered this question in another tab a moment ago.",
  422: "This answer could not be checked.",
};

const relativeDays = new Intl.RelativeTimeFormat(undefined, { numeric: "auto" });
const shortDate = new Intl.DateTimeFormat(undefined, {
  weekday: "short",
  day: "numeric",
  month: "short",
});

type SessionState =
  | { name: "loading" }
  | {
      name: "question";
      view: ReviewItemView;
      progress: SessionProgress;
      /** Why this question is in today's plan, when the server says. */
      reason: ReviewReason | null;
      /** Today's plan, for the time left; null if it could not be loaded. */
      plan: ReviewSessionView | null;
    }
  | { name: "nothing_due" }
  | { name: "done_for_today"; canExtend: boolean }
  | { name: "failed" };

/** GET /api/review/next, as the state the session moves to. */
async function loadNext(signal?: AbortSignal): Promise<SessionState | "signed_out"> {
  try {
    const response = await fetch("/api/review/next", { signal });
    if (response.status === 401) return "signed_out";
    if (!response.ok) throw new Error(`GET /api/review/next answered ${response.status}`);
    const next = reviewNextResponseSchema.parse(await response.json());
    if (next.state === "nothing_due") return { name: "nothing_due" };
    if (next.state === "done_for_today")
      return { name: "done_for_today", canExtend: next.can_extend };
    return {
      name: "question",
      view: next.item,
      progress: next.progress,
      reason: next.reason ?? null,
      plan: null,
    };
  } catch (error) {
    if (!signal?.aborted) console.error(error);
    return { name: "failed" };
  }
}

/**
 * POST /api/review/session (or /session/extend): today's plan with fresh progress. Only the time
 * left comes from it, so a failure just hides that.
 */
async function loadPlan(
  path: "/api/review/session" | "/api/review/session/extend",
  signal?: AbortSignal,
): Promise<ReviewSessionView | null> {
  try {
    const response = await fetch(path, { method: "POST", signal });
    if (!response.ok) throw new Error(`POST ${path} answered ${response.status}`);
    return reviewSessionViewSchema.parse(await response.json());
  } catch (error) {
    if (!signal?.aborted) console.error(error);
    return null;
  }
}

/** The next question and today's plan, fetched together. */
async function loadAll(signal?: AbortSignal): Promise<SessionState | "signed_out"> {
  const [next, plan] = await Promise.all([
    loadNext(signal),
    loadPlan("/api/review/session", signal),
  ]);
  return typeof next !== "string" && next.name === "question" ? { ...next, plan } : next;
}

/**
 * One question at a time from today's plan (GET /api/review/next), until it is done; then "Study
 * more" extends the plan. Every question, the first included, is fetched here after hydration
 * instead of being rendered on the server, so latency is measured the same way for all of them
 * (D-35).
 */
export function ReviewSession() {
  const router = useRouter();
  const [session, setSession] = useState<SessionState>({ name: "loading" });

  const show = useCallback(
    (next: SessionState | "signed_out") => {
      if (next === "signed_out") router.replace("/login");
      else setSession(next);
    },
    [router],
  );

  useEffect(() => {
    const controller = new AbortController();
    void loadAll(controller.signal).then((next) => {
      if (!controller.signal.aborted) show(next);
    });
    return () => controller.abort();
  }, [show]);

  function showNext() {
    setSession({ name: "loading" });
    void loadAll().then(show);
  }

  async function studyMore() {
    setSession({ name: "loading" });
    const extended = await loadPlan("/api/review/session/extend");
    if (extended === null) {
      setSession({ name: "failed" });
      return;
    }
    show(await loadAll());
  }

  switch (session.name) {
    case "loading":
      return <Loading>Loading your next question…</Loading>;
    case "question":
      return (
        <QuestionCard
          // A new key per presentation resets the confidence, the answer and the timer.
          key={session.view.presentation_token}
          view={session.view}
          progress={session.progress}
          reason={session.reason}
          remainingSec={session.plan?.remaining_sec ?? null}
          onNext={showNext}
          onSignedOut={() => router.replace("/login")}
        />
      );
    case "nothing_due":
      return (
        <Resting
          icon={<Inbox aria-hidden />}
          title="Nothing to review right now"
          action={
            <Link href="/notes" className={buttonVariants({ variant: "outline" })}>
              Open notes
            </Link>
          }
        >
          New questions show up here once they are generated from your notes.
        </Resting>
      );
    case "done_for_today":
      return (
        <Resting
          icon={<CircleCheck aria-hidden className="text-solid" />}
          title="Done for today"
          action={
            <div className="flex flex-wrap justify-center gap-2">
              {session.canExtend && <Button onClick={() => void studyMore()}>Study more</Button>}
              <Link href="/exams" className={buttonVariants({ variant: "outline" })}>
                Plan for an exam
              </Link>
            </div>
          }
        >
          {session.canExtend
            ? "You finished today’s plan. There is more you could review."
            : "Come back tomorrow for your next reviews."}
        </Resting>
      );
    case "failed":
      return (
        <div className="flex flex-col items-start gap-3">
          <p role="alert" className="text-destructive text-sm">
            Couldn&apos;t load your next question.
          </p>
          <Button variant="outline" onClick={showNext}>
            Try again
          </Button>
        </div>
      );
  }
}

/** No question to show: why, and what to do instead. */
const Resting = (props: ComponentProps<typeof Empty>) => (
  <div className="mt-4">
    <Empty {...props} />
  </div>
);

/** What the student did, kept so that a failed save is retried with exactly the same answer. */
interface Submission {
  optionId: string;
  confidence: Confidence;
  latencyMs: number;
}

type AnswerState =
  | { name: "unanswered" }
  | { name: "sending"; submission: Submission }
  | { name: "graded"; submission: Submission; result: ReviewResult }
  | { name: "failed"; submission: Submission; message: string; canRetry: boolean };

interface QuestionCardProps {
  view: ReviewItemView;
  progress: SessionProgress;
  reason: ReviewReason | null;
  /** Planned seconds left in today's plan, this question included; null when unknown. */
  remainingSec: number | null;
  onNext: () => void;
  onSignedOut: () => void;
}

/**
 * The stem comes first. Picking a confidence level reveals the options, and latency runs
 * from first render to submit.
 */
function QuestionCard({
  view,
  progress,
  reason,
  remainingSec,
  onNext,
  onSignedOut,
}: QuestionCardProps) {
  const [confidence, setConfidence] = useState<Confidence | null>(null);
  const [answer, setAnswer] = useState<AnswerState>({ name: "unanswered" });
  const shownAt = useRef(0);
  const confidenceLabel = useId();
  const question = useRef<HTMLHeadingElement>(null);
  const optionsHeading = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    if (confidence !== null) optionsHeading.current?.focus();
  }, [confidence]);

  useEffect(() => {
    shownAt.current = performance.now();
    question.current?.focus();
  }, []);

  function choose(optionId: string) {
    if (confidence === null) return;
    void send({
      optionId,
      confidence,
      latencyMs: Math.round(performance.now() - shownAt.current),
    });
  }

  async function send(submission: Submission) {
    setAnswer({ name: "sending", submission });
    try {
      const response = await fetch("/api/review/answer", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          presentation_token: view.presentation_token,
          confidence: submission.confidence,
          response: { kind: "mcq", option_id: submission.optionId },
          client_latency_ms: submission.latencyMs,
        }),
      });
      if (response.status === 401) {
        onSignedOut();
        return;
      }
      if (response.status === 410) {
        // Retired after it was shown. Nothing was recorded, so skip to the next one.
        onNext();
        return;
      }
      const refusal = REFUSALS[response.status];
      if (refusal) {
        setAnswer({ name: "failed", submission, message: refusal, canRetry: false });
        return;
      }
      if (!response.ok) throw new Error(`POST /api/review/answer answered ${response.status}`);
      const body = reviewAnswerResponseSchema.parse(await response.json());
      // Only MCQs are presented so far, and they are graded at once. Short answers (202) will
      // get their result on /events.
      if (body.status === "grading") throw new Error(`review ${body.review_id} is still grading`);
      setAnswer({ name: "graded", submission, result: body.result });
    } catch (error) {
      console.error(error);
      // Safe to retry: the presentation token makes a second save of the same answer a no-op.
      setAnswer({
        name: "failed",
        submission,
        message: "Your answer could not be saved.",
        canRetry: true,
      });
    }
  }

  const answered = answer.name !== "unanswered";
  const chosen = answered ? answer.submission.optionId : null;
  const result = answer.name === "graded" ? answer.result : null;

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col gap-2.5">
        <p className="text-muted-foreground text-sm">
          {progress.done} of {progress.planned} done today
          {remainingSec !== null && remainingSec > 0 && (
            <> · about {Math.max(1, Math.round(remainingSec / 60))} min left</>
          )}
        </p>
        <SegmentedProgress
          done={progress.done}
          planned={progress.planned}
          label="Questions done today"
        />
      </div>
      <Panel>
        <p className="flex flex-wrap items-center gap-x-2 gap-y-0.5 px-3 py-2 text-sm">
          <span aria-hidden className={cn("size-2 rounded-full", CATEGORY_DOT[view.category])} />
          <span className="font-medium">{CATEGORY_LABELS[view.category]}</span>
          <span className="text-muted-foreground">
            {reason?.kind === "exam" ? reason.message : WHY[view.category]}
          </span>
        </p>
        <PanelBody className="flex flex-col gap-6 p-4 sm:p-6">
          <h2
            ref={question}
            tabIndex={-1}
            className="text-xl font-semibold text-pretty break-words outline-none sm:text-2xl"
          >
            {view.item.prompt}
          </h2>
          <div className="flex flex-col gap-2.5">
            <p id={confidenceLabel} className="text-sm font-medium">
              How sure are you?
            </p>
            <div role="group" aria-labelledby={confidenceLabel} className="grid grid-cols-3 gap-2">
              {CONFIDENCES.map(({ value, label, hint }) => {
                const picked = confidence === value;
                return (
                  <button
                    key={value}
                    type="button"
                    aria-pressed={picked}
                    disabled={confidence !== null}
                    onClick={() => setConfidence(value)}
                    className={cn(
                      "flex flex-col gap-0.5 rounded-lg border px-2 py-2.5 transition-colors sm:px-3 sm:text-start",
                      picked
                        ? "border-foreground bg-foreground text-background"
                        : "border-input bg-card not-disabled:hover:border-foreground/40 not-disabled:hover:bg-accent disabled:opacity-50",
                    )}
                  >
                    <span className="flex flex-col items-center gap-1.5 text-sm font-medium whitespace-nowrap sm:flex-row sm:gap-2">
                      <ConfidenceMark confidence={value} />
                      {label}
                    </span>
                    <span
                      className={cn(
                        "hidden text-[0.8125rem] sm:block",
                        picked ? "opacity-75" : "text-muted-foreground",
                      )}
                    >
                      {hint}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
          {confidence === null ? (
            <p className="text-muted-foreground text-sm">
              Recall the answer first. Your options appear after you choose.
            </p>
          ) : (
            <div className="flex flex-col gap-2.5">
              <h3 ref={optionsHeading} tabIndex={-1} className="text-sm font-medium outline-none">
                Choose your answer
              </h3>
              <ul aria-label="Options" className="flex flex-col gap-2">
                {view.item.options.map((option, index) => (
                  <li key={option.id}>
                    <OptionButton
                      letter={String.fromCharCode(65 + index)}
                      option={option}
                      misconception={result?.misconception != null}
                      mark={markOf(option, chosen, result)}
                      disabled={answered}
                      onChoose={() => choose(option.id)}
                    />
                  </li>
                ))}
              </ul>
            </div>
          )}
          {answer.name === "sending" && <Loading>Checking…</Loading>}
          {answer.name === "failed" && (
            <p role="alert" className="text-destructive text-sm">
              {answer.message}
            </p>
          )}
          {result && <Reveal result={result} />}
        </PanelBody>
        {(answer.name === "graded" || answer.name === "failed") && (
          <div className="flex justify-end gap-2 p-2">
            {answer.name === "failed" && answer.canRetry ? (
              <>
                <Button variant="outline" onClick={onNext}>
                  Skip
                </Button>
                <Button onClick={() => void send(answer.submission)}>Try again</Button>
              </>
            ) : (
              <Button size="lg" onClick={onNext}>
                Next question
              </Button>
            )}
          </div>
        )}
      </Panel>
    </div>
  );
}

function markOf(option: McqOption, chosen: string | null, result: ReviewResult | null): Mark {
  if (result === null) return option.id === chosen ? "chosen" : null;
  // Option texts are unique within an item (contracts/item.ts), so the text names the right one.
  if (option.text === result.correct_answer) return "right";
  return option.id === chosen ? "wrong" : null;
}

function Reveal({ result }: { result: ReviewResult }) {
  const { misconception } = result;
  const ResultIcon = result.correct ? CircleCheck : CircleX;
  const container = useRef<HTMLDivElement>(null);

  // Focus moves here, so a screen reader reads the result out, and Tab reaches "Next question".
  useEffect(() => {
    container.current?.focus();
  }, []);

  return (
    <div
      ref={container}
      tabIndex={-1}
      className={cn(
        "flex flex-col gap-3 rounded-lg border p-4 text-[0.9375rem] leading-relaxed outline-none",
        misconception
          ? "border-misconception/35 bg-misconception/5"
          : result.correct
            ? "border-solid/35 bg-solid/5"
            : "border-fading/45 bg-fading/6",
      )}
    >
      <div className="flex items-center gap-2">
        <ResultIcon
          aria-hidden
          className={cn(
            "size-5 shrink-0",
            misconception ? "text-misconception" : result.correct ? "text-solid" : "text-fading",
          )}
        />
        <p className="font-semibold">
          {misconception ? "Misconception" : result.correct ? "Correct" : "Not quite"}
        </p>
      </div>
      {misconception ? (
        // A confident wrong answer: the learning moment of 05 §6.4.
        <p>
          You were sure it was “{misconception.your_answer}”, but the answer is “
          {misconception.correct_answer}”. Here’s what your notes say:
        </p>
      ) : (
        !result.correct && <p>The answer is “{result.correct_answer}”.</p>
      )}
      <Quote title={result.citation.title} page={result.citation.page}>
        {result.citation.snippet}
      </Quote>
      {!result.correct && result.feedback === undefined && (
        <ExplainFromNotes itemId={result.item_id} />
      )}
      <p className="text-muted-foreground text-sm">
        Next review {relativeDays.format(result.scheduled_days, "day")} (
        {shortDate.format(new Date(result.next_due_at))}).
      </p>
    </div>
  );
}
