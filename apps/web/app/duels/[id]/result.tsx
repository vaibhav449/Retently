"use client";

import type { Duel, DuelResultQuestion } from "@repo/contracts";
import { Check, ChevronDown, Minus, X } from "lucide-react";
import Link from "next/link";
import { Panel, PanelBody, PanelHead, Stat } from "@/components/panel";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { LocalTime } from "../local-time";
import { duration, outcomeDetail, outcomeTitle } from "../text";
import { type Act, ActionButton } from "./action";
import { Options } from "./play";

/** Who won and why, or the reader's own score while the opponent still plays. */
export function Result({ duel }: { duel: Duel }) {
  const { you, opponent, outcome } = duel;
  const name = opponent?.name ?? "Your opponent";
  return (
    <Panel aria-live="polite">
      <PanelBody>
        <div className="flex flex-wrap items-end justify-between gap-x-8 gap-y-5 px-4 py-5 sm:py-6">
          <div className="flex max-w-md flex-col gap-1.5">
            <h2 className="text-2xl font-semibold text-balance sm:text-3xl">
              {outcome ? outcomeTitle(outcome, name) : `You got ${you.score} of 10 right.`}
            </h2>
            <p className="text-muted-foreground text-sm text-pretty">
              {outcome ? (
                outcomeDetail(outcome, you, opponent)
              ) : opponent ? (
                <>
                  It took you {duration(you.total_ms)}. {name} has answered {opponent.answered} of
                  10
                  {duel.play_by && (
                    <>
                      {" "}
                      and has until <LocalTime iso={duel.play_by} />
                    </>
                  )}
                  .
                </>
              ) : (
                <>
                  It took you {duration(you.total_ms)}. Whoever joins by{" "}
                  <LocalTime iso={duel.join_by} /> plays the same ten questions.
                </>
              )}
            </p>
          </div>
          <Link href="/duels/new" className={buttonVariants({ variant: "outline" })}>
            Start another duel
          </Link>
        </div>
        {outcome && opponent && (
          <dl className="bg-border grid grid-cols-2 gap-px border-t bg-clip-padding">
            <Stat label="You" value={you.score} hint={duration(you.total_ms)} />
            <Stat label={opponent.name} value={opponent.score} hint={duration(opponent.total_ms)} />
          </dl>
        )}
      </PanelBody>
    </Panel>
  );
}

const FROM: Record<DuelResultQuestion["from"], (opponent: string) => string> = {
  you: () => "From your note",
  opponent: (opponent) => `From ${opponent}'s note`,
  general: () => "General question",
};

/** All ten questions with both answers, once the reader may see them. */
export function Questions({ duel, act }: { duel: Duel; act: Act }) {
  if (!duel.results) return null;
  const opponent = duel.opponent?.name ?? "them";
  return (
    <Panel aria-labelledby="questions-heading">
      <PanelHead id="questions-heading" title="The ten questions">
        <span className="text-muted-foreground text-[0.8125rem]">You, then {opponent}</span>
      </PanelHead>
      <PanelBody>
        <ol className="divide-y">
          {duel.results.map((question) => (
            <li key={question.id}>
              <ResultQuestion question={question} opponent={opponent}>
                {question.flagged_by_you ? (
                  <p className="text-muted-foreground text-sm">
                    {question.voided
                      ? "You both marked this one as wrong, so it doesn't count."
                      : "You marked this one as wrong. If your opponent does too, it won't count."}
                  </p>
                ) : (
                  <ActionButton
                    label="This answer is wrong"
                    variant="outline"
                    onClick={() => act(`questions/${question.id}/flag`)}
                  />
                )}
              </ResultQuestion>
            </li>
          ))}
        </ol>
      </PanelBody>
    </Panel>
  );
}

/** One question, folded up: who got it right, and inside it the answers and the explanation. */
export function ResultQuestion({
  question,
  opponent,
  open,
  children,
}: {
  question: DuelResultQuestion;
  opponent: string;
  open?: boolean;
  children?: React.ReactNode;
}) {
  const { yours, theirs } = question;
  return (
    <details open={open} className="group text-sm">
      <summary className="hover:bg-accent flex cursor-pointer list-none items-start gap-3 px-4 py-3 transition-colors focus-visible:outline-offset-[-2px] [&::-webkit-details-marker]:hidden">
        <span className="text-muted-foreground w-5 shrink-0 tabular-nums">{question.position}</span>
        <span
          className={cn(
            "min-w-0 flex-1 font-medium break-words",
            question.voided && "text-muted-foreground line-through",
          )}
        >
          {question.prompt}
        </span>
        <AnswerMark who="You" answer={yours} />
        <AnswerMark who={opponent} answer={theirs} />
        <ChevronDown
          aria-hidden
          className="text-muted-foreground mt-0.5 size-4 shrink-0 transition-transform group-open:rotate-180"
        />
      </summary>
      <div className="flex flex-col gap-3 px-4 pt-1 pb-4">
        <Options
          question={question}
          mark={(id) =>
            id === question.answer_option_id ? "right" : id === yours?.option_id ? "wrong" : null
          }
          disabled
        />
        <p className="leading-relaxed">{question.explanation}</p>
        <p className="text-muted-foreground flex flex-wrap items-center gap-x-3 gap-y-1 text-[0.8125rem]">
          <span>{FROM[question.from](opponent)}</span>
          {yours && <span>You: {duration(yours.latency_ms)}</span>}
          {theirs && (
            <span>
              {opponent}: {duration(theirs.latency_ms)}
            </span>
          )}
          {question.voided && (
            <span className="text-foreground font-medium">Doesn&apos;t count</span>
          )}
        </p>
        {children}
      </div>
    </details>
  );
}

function AnswerMark({ who, answer }: { who: string; answer: { correct: boolean } | null }) {
  const Icon = answer === null ? Minus : answer.correct ? Check : X;
  const text = answer === null ? "no answer yet" : answer.correct ? "right" : "wrong";
  return (
    <span title={`${who}: ${text}`} className="mt-0.5 shrink-0">
      <Icon
        aria-hidden
        className={cn(
          "size-4",
          answer === null ? "text-muted-foreground" : answer.correct ? "text-solid" : "text-fading",
        )}
      />
      <span className="sr-only">
        {who}: {text}.
      </span>
    </span>
  );
}
