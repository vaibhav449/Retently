"use client";

import {
  type Duel,
  type DuelAnswerResponse,
  duelAnswerResponseSchema,
  type DuelNextResponse,
  duelNextResponseSchema,
  type DuelPlayer,
  type DuelQuestion,
} from "@repo/contracts";
import { CircleCheck, CircleX, Clock3, Swords } from "lucide-react";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import { Loading } from "@/components/page";
import { type Mark, OptionButton, SegmentedProgress } from "@/components/question";
import { Button } from "@/components/ui/button";
import { call, failureText, RequestFailed } from "@/lib/duel-client";
import { cn } from "@/lib/utils";
import { DUEL_BUTTON, DUEL_HUE, Problem } from "../parts";

type State =
  | { name: "start" }
  | { name: "loading" }
  /** `option` is what was sent: an id, null after a timeout, undefined while it is open. */
  | { name: "question"; question: DuelQuestion; option?: string | null; problem?: string }
  | { name: "reveal"; question: DuelQuestion; reply: DuelAnswerResponse }
  | { name: "problem"; message: string };

/**
 * The ten questions, one at a time. The server keeps the clock and the score; this only shows
 * them, so a reload, a second tab or a lost connection never changes a result.
 */
export function Play({
  duel,
  onStart,
  onDone,
}: {
  duel: Duel;
  /** The first question of this visit is coming. */
  onStart: () => void;
  /** Nothing is left to play: the page reads the duel again. */
  onDone: () => Promise<void>;
}) {
  const [state, setState] = useState<State>(duel.current ? { name: "loading" } : { name: "start" });
  const [players, setPlayers] = useState({ you: duel.you, opponent: duel.opponent });
  // What the last answer said, unless the page heard of a later one.
  const opponent = players.opponent ?? duel.opponent;

  const ask = () => call(`/api/duels/${duel.id}/next`, duelNextResponseSchema, { method: "POST" });

  async function show(step: DuelNextResponse) {
    if (step.state === "done") return onDone();
    onStart();
    setState({ name: "question", question: step.question });
  }
  async function refused(error: unknown) {
    if (isOver(error)) await onDone();
    setState({ name: "problem", message: failureText(error) });
  }
  function next() {
    setState({ name: "loading" });
    ask().then(show).catch(refused);
  }

  // After a reload in the middle of a question: its clock kept running, so ask how much is left.
  const resume = useEffectEvent(() => {
    if (duel.current) ask().then(show).catch(refused);
  });
  useEffect(() => resume(), []);

  async function answer(question: DuelQuestion, option: string | null) {
    setState({ name: "question", question, option });
    try {
      const reply = await call(`/api/duels/${duel.id}/answers`, duelAnswerResponseSchema, {
        method: "POST",
        body: { question_id: question.id, option_id: option },
      });
      setPlayers({ you: reply.you, opponent: reply.opponent });
      setState({ name: "reveal", question, reply });
    } catch (error) {
      if (isOver(error)) await onDone();
      setState({ name: "question", question, option, problem: failureText(error) });
    }
  }

  const answered = Math.max(players.you.answered, duel.you.answered);
  return (
    <section className="study-panel flex flex-col gap-5" aria-label="The duel">
      <Scores you={players.you} opponent={opponent} />
      <SegmentedProgress done={answered} planned={10} label="Questions answered" hue={DUEL_HUE} />
      {state.name === "start" && <Start duel={duel} onStart={next} />}
      {state.name === "loading" && <Loading>Getting the question…</Loading>}
      {state.name === "problem" && (
        <div className="flex flex-col items-start gap-3">
          <Problem>{state.message}</Problem>
          <Button className={DUEL_BUTTON} onClick={next}>
            Try again
          </Button>
        </div>
      )}
      {state.name === "question" && (
        <Question
          key={state.question.id}
          question={state.question}
          option={state.option}
          problem={state.problem}
          onAnswer={(option) => void answer(state.question, option)}
        />
      )}
      {state.name === "reveal" && (
        <Reveal
          question={state.question}
          reply={state.reply}
          onNext={() => (state.reply.you.finished ? void onDone() : next())}
        />
      )}
    </section>
  );
}

/** The duel ended or changed while the question was open: the page must read it again. */
const isOver = (error: unknown) =>
  error instanceof RequestFailed && ["over", "not_ready", "not_found"].includes(error.code);

function Scores({ you, opponent }: { you: DuelPlayer; opponent: DuelPlayer | null }) {
  return (
    <div className="flex items-stretch gap-3">
      <Score name="You" score={you.score} highlight />
      <span aria-hidden className="text-muted-foreground self-center text-sm font-bold">
        vs
      </span>
      {opponent ? (
        <Score name={opponent.name} score={opponent.score} />
      ) : (
        <p className="text-muted-foreground flex-1 self-center text-sm">
          Your opponent hasn&apos;t joined yet.
        </p>
      )}
    </div>
  );
}

function Score({
  name,
  score,
  highlight = false,
}: {
  name: string;
  score: number;
  highlight?: boolean;
}) {
  return (
    <p
      className={cn(
        "flex min-w-0 flex-1 items-center justify-between gap-2 rounded-xl px-4 py-2",
        highlight ? "bg-duels/12" : "bg-muted/70",
      )}
    >
      <span className="truncate text-sm font-semibold">{name}</span>
      <span className="font-display text-2xl font-bold tabular-nums">
        {score}
        <span className="sr-only"> right</span>
      </span>
    </p>
  );
}

function Start({ duel, onStart }: { duel: Duel; onStart: () => void }) {
  const left = 10 - duel.you.answered;
  return (
    <div className="flex flex-col items-start gap-4">
      <div>
        <h2 className="font-display text-2xl font-bold">
          {left === 10 ? "Ready when you are." : `${left} questions to go.`}
        </h2>
        <p className="text-muted-foreground max-w-lg text-sm">
          {duel.seconds_per_question} seconds for each question. The clock starts when you see it
          and keeps running if you leave, so start when you have a few quiet minutes. You can stop
          between two questions.
        </p>
      </div>
      <Button size="lg" className={DUEL_BUTTON} onClick={onStart}>
        <Swords aria-hidden />
        {left === 10 ? "Start" : "Continue"}
      </Button>
    </div>
  );
}

function Question({
  question,
  option,
  problem,
  onAnswer,
}: {
  question: DuelQuestion;
  option: string | null | undefined;
  problem: string | undefined;
  onAnswer: (option: string | null) => void;
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => heading.current?.focus(), []);
  const sent = option !== undefined;

  return (
    <div className="flex flex-col gap-4">
      <Timer
        msLeft={question.ms_left}
        msLimit={question.ms_limit}
        stopped={sent}
        onTimeout={() => onAnswer(null)}
      />
      <h2
        ref={heading}
        tabIndex={-1}
        className="text-lg leading-snug font-semibold outline-none sm:text-xl"
      >
        <span className="sr-only">Question {question.position} of 10: </span>
        {question.prompt}
      </h2>
      <Options
        question={question}
        mark={(id) => (id === option ? "chosen" : null)}
        disabled={sent}
        onChoose={onAnswer}
      />
      {problem && (
        <div className="flex flex-col items-start gap-2">
          <Problem>{problem}</Problem>
          <Button variant="outline" onClick={() => onAnswer(option ?? null)}>
            Send my answer again
          </Button>
        </div>
      )}
    </div>
  );
}

export function Options({
  question,
  mark,
  disabled,
  onChoose,
}: {
  question: Pick<DuelQuestion, "options">;
  mark: (optionId: string) => Mark;
  disabled: boolean;
  onChoose?: (optionId: string) => void;
}) {
  return (
    <div className="grid gap-2" role="group" aria-label="Answers">
      {question.options.map((option, index) => (
        <OptionButton
          key={option.id}
          hue={DUEL_HUE}
          letter={String.fromCharCode(65 + index)}
          option={option}
          misconception={false}
          mark={mark(option.id)}
          disabled={disabled}
          onChoose={() => onChoose?.(option.id)}
        />
      ))}
    </div>
  );
}

/** When a screen reader hears how much time is left. */
const WARN_AT_SECONDS = 10;

function Timer({
  msLeft,
  msLimit,
  stopped,
  onTimeout,
}: {
  msLeft: number;
  msLimit: number;
  stopped: boolean;
  onTimeout: () => void;
}) {
  const [left, setLeft] = useState(msLeft);
  const timeout = useEffectEvent(onTimeout);

  useEffect(() => {
    if (stopped) return;
    const end = performance.now() + msLeft;
    const timer = setInterval(() => {
      const now = Math.max(0, end - performance.now());
      setLeft(now);
      if (now === 0) {
        clearInterval(timer);
        timeout();
      }
    }, 200);
    return () => clearInterval(timer);
  }, [msLeft, stopped]);

  const seconds = Math.ceil(left / 1000);
  const hurry = seconds <= WARN_AT_SECONDS;
  return (
    <div className="flex items-center gap-3">
      <span
        role="timer"
        className={cn(
          "flex w-16 items-center gap-1.5 text-sm font-bold tabular-nums",
          hurry ? "text-destructive" : "text-muted-foreground",
        )}
      >
        <Clock3 aria-hidden className="size-4" />
        {seconds} s
      </span>
      <div aria-hidden className="bg-muted h-1.5 flex-1 overflow-hidden rounded-full">
        <div
          className={cn(
            "h-full rounded-full transition-[width] duration-200 ease-linear",
            hurry ? "bg-destructive" : "bg-duels",
          )}
          style={{ width: `${(100 * left) / msLimit}%` }}
        />
      </div>
      <span className="sr-only" aria-live="assertive">
        {hurry && seconds > 0 ? `${WARN_AT_SECONDS} seconds left` : ""}
      </span>
    </div>
  );
}

function Reveal({
  question,
  reply,
  onNext,
}: {
  question: DuelQuestion;
  reply: DuelAnswerResponse;
  onNext: () => void;
}) {
  const result = useRef<HTMLDivElement>(null);
  // Focus moves here, so a screen reader reads the result, and Tab reaches the next button.
  useEffect(() => result.current?.focus(), []);
  const Icon = reply.correct ? CircleCheck : reply.option_id === null ? Clock3 : CircleX;

  return (
    <div className="flex flex-col gap-4">
      <h2 className="text-lg leading-snug font-semibold sm:text-xl">{question.prompt}</h2>
      <Options
        question={question}
        mark={(id) =>
          id === reply.answer_option_id ? "right" : id === reply.option_id ? "wrong" : null
        }
        disabled
      />
      <div
        ref={result}
        tabIndex={-1}
        className={cn(
          "focus-visible:ring-ring/50 flex flex-col gap-1 rounded-xl border p-4 outline-none focus-visible:ring-3",
          reply.correct ? "border-solid/30 bg-solid/5" : "border-fading/30 bg-fading/5",
        )}
      >
        <p
          className={cn(
            "flex items-center gap-2 font-semibold",
            reply.correct ? "text-solid" : "text-fading",
          )}
        >
          <Icon aria-hidden className="size-5" />
          {reply.correct ? "Right" : reply.option_id === null ? "Time's up" : "Not this one"}
        </p>
        <p className="text-sm leading-relaxed">{reply.explanation}</p>
      </div>
      <Button size="lg" className={`${DUEL_BUTTON} self-end`} onClick={onNext}>
        {reply.you.finished ? "See the result" : "Next question"}
      </Button>
    </div>
  );
}
