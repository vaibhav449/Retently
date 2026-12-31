"use client";

import {
  type Citation,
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
import {
  Check,
  CircleCheck,
  CircleX,
  Inbox,
  Lightbulb,
  PartyPopper,
  ShieldQuestion,
  ThumbsUp,
  X,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { type ReactNode, useCallback, useEffect, useId, useRef, useState } from "react";
import { Loading } from "@/components/page";
import { CelebrationCursor } from "@/components/react-bits/celebration-cursor";
import { Button, buttonVariants } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { cn } from "@/lib/utils";
import { ExplainFromNotes } from "@/components/explain-from-notes";

/** Confidence levels, each in its own colour (packages/docs/ui-design.md §2). */
const CONFIDENCES: {
  value: Confidence;
  label: string;
  hint: string;
  hue: string;
  icon: typeof Check;
}[] = [
  { value: "sure", label: "Sure", hint: "I know this", hue: "var(--sure)", icon: ThumbsUp },
  {
    value: "think_so",
    label: "Think so",
    hint: "Fairly confident",
    hue: "var(--think)",
    icon: Lightbulb,
  },
  {
    value: "no_idea",
    label: "No idea",
    hint: "A guess",
    hue: "var(--unsure)",
    icon: ShieldQuestion,
  },
];

const CATEGORY_LABELS: Record<ReviewCategory, string> = {
  new: "New",
  review: "Review",
  misconception: "Retest",
};

const CATEGORY_HUE: Record<ReviewCategory, string> = {
  new: "var(--fresh)",
  review: "var(--fading)",
  misconception: "var(--misconception)",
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
        <Notice
          hue="var(--notes)"
          icon={<Inbox aria-hidden className="size-6" />}
          title="Nothing to review right now"
          action={
            <Link href="/notes" className={buttonVariants({ variant: "outline" })}>
              Open notes
            </Link>
          }
        >
          New questions show up here once they are generated from your notes.
        </Notice>
      );
    case "done_for_today": {
      const planExam = (
        <Link href="/exams" className={buttonVariants({ variant: "outline" })}>
          Plan for an exam
        </Link>
      );
      // "All caught up" (adapted from React Bits Pro `empty-state-3`), with a confetti burst
      // (React Bits Starter `celebration-cursor`) for finishing the plan.
      return (
        <CelebrationCursor
          interactive={false}
          colors={["#4f46e5", "#7c3aed", "#0d9488", "#f59e0b", "#ec4899"]}
          className="min-h-0 rounded-[1.5rem]"
        >
          <Notice
            hue="var(--solid)"
            icon={<PartyPopper aria-hidden className="size-6" />}
            title="Done for today"
            action={
              session.canExtend ? (
                <>
                  <Button
                    size="lg"
                    className="bg-review hover:bg-review/90 text-white dark:text-[#0b0d17]"
                    onClick={() => void studyMore()}
                  >
                    Study more
                  </Button>
                  {planExam}
                </>
              ) : (
                planExam
              )
            }
          >
            {session.canExtend
              ? "You finished today’s plan. There is more you could review."
              : "Come back tomorrow for your next reviews."}
          </Notice>
        </CelebrationCursor>
      );
    }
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
    <Card className="ring-review/15 rounded-[1.5rem] shadow-[0_24px_60px_-34px_var(--review)] [--card-spacing:--spacing(5)] sm:[--card-spacing:--spacing(8)]">
      <CardHeader className="gap-3">
        <SegmentedProgress done={progress.done} planned={progress.planned} />
        <CardDescription className="flex flex-wrap items-center gap-2 font-medium">
          <span
            className="hue-chip"
            style={{ "--hue": CATEGORY_HUE[view.category] } as React.CSSProperties}
          >
            <span aria-hidden className="size-1.5 rounded-full bg-current" />
            {CATEGORY_LABELS[view.category]}
          </span>
          {progress.done} of {progress.planned} done today
          {remainingSec !== null && remainingSec > 0 && (
            <> · about {Math.max(1, Math.round(remainingSec / 60))} min left</>
          )}
        </CardDescription>
        <p className="bg-review/8 text-review flex items-start gap-2 justify-self-start rounded-lg px-2.5 py-1.5 text-xs font-medium">
          <Lightbulb aria-hidden className="mt-px size-3.5 shrink-0" />
          {reason?.kind === "exam" ? reason.message : WHY[view.category]}
        </p>
        <CardTitle className="pt-2">
          <h2
            ref={question}
            tabIndex={-1}
            className="font-display text-2xl leading-[1.15] font-bold tracking-tight sm:text-3xl"
          >
            {view.item.prompt}
          </h2>
        </CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-6">
        <div className="flex flex-col gap-2">
          <p id={confidenceLabel} className="text-sm font-medium">
            How sure are you?
          </p>
          <div
            role="group"
            aria-labelledby={confidenceLabel}
            className="grid grid-cols-3 gap-2 sm:gap-3"
          >
            {CONFIDENCES.map(({ value, label, hint, hue, icon: Icon }) => {
              const picked = confidence === value;
              return (
                <button
                  key={value}
                  type="button"
                  aria-pressed={picked}
                  disabled={confidence !== null}
                  onClick={() => setConfidence(value)}
                  style={{ "--hue": hue } as React.CSSProperties}
                  className={cn(
                    "flex flex-col items-center gap-1 rounded-2xl border-2 px-2 py-3 text-center transition-all outline-none focus-visible:ring-3 focus-visible:ring-(--hue)/40 sm:py-4",
                    picked
                      ? "border-(--hue) bg-(--hue) text-white shadow-[0_12px_28px_-14px_var(--hue)] dark:text-[#0b0d17]"
                      : "border-(--hue)/30 bg-(--hue)/6 text-(--hue) hover:-translate-y-0.5 hover:border-(--hue)/60 hover:bg-(--hue)/12",
                    confidence !== null && !picked && "opacity-40",
                  )}
                >
                  <Icon aria-hidden className="size-5" />
                  <span className="text-sm font-bold sm:text-base">{label}</span>
                  <span
                    className={cn(
                      "hidden text-xs sm:block",
                      picked ? "opacity-85" : "text-muted-foreground",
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
          <p className="text-muted-foreground border-t pt-4 text-sm">
            Recall the answer first. Your options appear after you choose.
          </p>
        ) : (
          <div className="flex flex-col gap-3 border-t pt-4">
            <h3 ref={optionsHeading} tabIndex={-1} className="text-sm font-medium">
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
      </CardContent>
      {answer.name === "graded" && (
        <CardFooter className="justify-end">
          <Button
            size="lg"
            className="bg-review hover:bg-review/90 text-white dark:text-[#0b0d17]"
            onClick={onNext}
          >
            Next question
          </Button>
        </CardFooter>
      )}
      {answer.name === "failed" && (
        <CardFooter className="gap-2">
          {answer.canRetry ? (
            <>
              <Button onClick={() => void send(answer.submission)}>Try again</Button>
              <Button variant="outline" onClick={onNext}>
                Skip
              </Button>
            </>
          ) : (
            <Button onClick={onNext}>Next question</Button>
          )}
        </CardFooter>
      )}
    </Card>
  );
}

type Mark = "chosen" | "right" | "wrong" | null;

function markOf(option: McqOption, chosen: string | null, result: ReviewResult | null): Mark {
  if (result === null) return option.id === chosen ? "chosen" : null;
  // Option texts are unique within an item (contracts/item.ts), so the text names the right one.
  if (option.text === result.correct_answer) return "right";
  return option.id === chosen ? "wrong" : null;
}

interface OptionButtonProps {
  letter: string;
  option: McqOption;
  /** The answer was a confident wrong one: the wrong option shows in the misconception colour. */
  misconception: boolean;
  mark: Mark;
  disabled: boolean;
  onChoose: () => void;
}

function OptionButton({
  letter,
  option,
  misconception,
  mark,
  disabled,
  onChoose,
}: OptionButtonProps) {
  return (
    <Button
      variant="outline"
      disabled={disabled}
      onClick={onChoose}
      className={cn(
        "hover:border-review/50 hover:bg-review/5 h-auto min-h-13 w-full justify-start gap-3 rounded-xl px-3 py-2.5 text-left text-[15px] whitespace-normal",
        mark !== null && "disabled:opacity-100",
        mark === "chosen" && "border-review bg-review/8",
        mark === "right" && "border-solid/60 bg-solid/10",
        mark === "wrong" &&
          (misconception
            ? "border-misconception/60 bg-misconception/10"
            : "border-fading/60 bg-fading/10"),
      )}
    >
      <span
        aria-hidden
        className={cn(
          "bg-muted text-muted-foreground flex size-7 shrink-0 items-center justify-center rounded-lg text-xs font-bold",
          mark === "right" && "bg-solid text-white dark:text-[#0b0d17]",
          mark === "wrong" &&
            (misconception
              ? "bg-misconception text-white dark:text-[#0b0d17]"
              : "bg-fading/15 text-fading"),
          mark === "chosen" && "bg-review text-white dark:text-[#0b0d17]",
        )}
      >
        {letter}
      </span>
      <span className="flex-1">{option.text}</span>
      {mark === "right" && (
        <>
          <Check aria-hidden className="text-solid" />
          <span className="sr-only">(correct answer)</span>
        </>
      )}
      {mark === "wrong" && (
        <>
          <X aria-hidden className={misconception ? "text-misconception" : "text-fading"} />
          <span className="sr-only">(your answer)</span>
        </>
      )}
    </Button>
  );
}

function Reveal({ result }: { result: ReviewResult }) {
  const { misconception } = result;
  const tone = misconception ? "text-misconception" : result.correct ? "text-solid" : "text-fading";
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
        "focus-visible:ring-ring/50 flex flex-col gap-3 rounded-xl border p-4 outline-none focus-visible:ring-3",
        misconception
          ? "border-misconception/30 bg-misconception/5"
          : result.correct
            ? "border-solid/30 bg-solid/5"
            : "border-fading/30 bg-fading/5",
      )}
    >
      <div className="flex items-center gap-2">
        <ResultIcon aria-hidden className={cn("size-5 shrink-0", tone)} />
        <p className={cn("text-base font-semibold", tone)}>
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
      <CitationQuote citation={result.citation} />
      {!result.correct && result.feedback === undefined && (
        <ExplainFromNotes itemId={result.item_id} />
      )}
      <p className="text-muted-foreground border-t pt-3 text-sm">
        Next review {relativeDays.format(result.scheduled_days, "day")} (
        {shortDate.format(new Date(result.next_due_at))}).
      </p>
    </div>
  );
}

/** Plain text until the Citation component (Phase 2) links to the note block or the PDF page. */
function CitationQuote({ citation }: { citation: Citation }) {
  return (
    <figure className="bg-card border-notes rounded-r-lg border-l-4 py-2 pr-3 pl-3">
      <blockquote className="text-sm">{citation.snippet}</blockquote>
      <figcaption className="text-muted-foreground mt-1 text-xs">
        {citation.title}
        {citation.page !== undefined && `, page ${citation.page}`}
      </figcaption>
    </figure>
  );
}

function Notice({
  hue = "var(--primary)",
  icon,
  title,
  children,
  action,
}: {
  hue?: string;
  icon: ReactNode;
  title: string;
  children: ReactNode;
  action?: ReactNode;
}) {
  return (
    <Card className="rounded-[1.5rem] py-6">
      <CardHeader className="justify-items-center gap-2 py-6 text-center">
        <span
          className="study-icon mb-2 size-14 rounded-2xl"
          style={{ "--hue": hue } as React.CSSProperties}
        >
          {icon}
        </span>
        <CardTitle className="font-display text-3xl font-bold tracking-tight">{title}</CardTitle>
        <CardDescription>{children}</CardDescription>
      </CardHeader>
      {action && (
        <CardFooter className="flex-wrap justify-center gap-2 border-0 bg-transparent">
          {action}
        </CardFooter>
      )}
    </Card>
  );
}

/**
 * Today's plan as one segment per question: done ones filled, the current one pulsing (adapted
 * from React Bits Starter `story-player`'s segmented progress). Long plans fall back to one bar.
 */
function SegmentedProgress({ done, planned }: { done: number; planned: number }) {
  const props = {
    role: "progressbar",
    "aria-label": "Questions done today",
    "aria-valuemin": 0,
    "aria-valuemax": planned,
    "aria-valuenow": done,
  } as const;
  if (planned <= 0 || planned > 40) {
    return (
      <div {...props} className="bg-muted mb-2 h-2 w-full overflow-hidden rounded-full">
        <div
          className="bg-review h-full rounded-full transition-all"
          style={{ width: `${planned > 0 ? Math.min(100, (100 * done) / planned) : 0}%` }}
        />
      </div>
    );
  }
  return (
    <div {...props} className="mb-2 flex w-full gap-1">
      {Array.from({ length: planned }, (_, index) => (
        <span
          key={index}
          className={cn(
            "h-2 flex-1 rounded-full transition-colors duration-500",
            index < done ? "bg-review" : index === done ? "bg-review/45 animate-pulse" : "bg-muted",
          )}
        />
      ))}
    </div>
  );
}
