"use client";

import type { ExplanationReply } from "@repo/contracts";
import { BookOpen, LoaderCircle, Sparkles } from "lucide-react";
import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { explainFromNotes } from "@/lib/explain-action";

type State =
  | { name: "idle" }
  | { name: "done"; explanation: ExplanationReply }
  | { name: "error"; message: string };

/**
 * "Explain from my notes": asks for an explanation of the student's last wrong answer to this
 * question, written only from the passage the question came from, and shows it with that source.
 */
export function ExplainFromNotes({ itemId }: { itemId: string }) {
  const [state, setState] = useState<State>({ name: "idle" });
  const [pending, startTransition] = useTransition();

  const ask = () =>
    startTransition(async () => {
      const outcome = await explainFromNotes(itemId);
      setState(
        outcome.ok
          ? { name: "done", explanation: outcome.explanation }
          : { name: "error", message: outcome.message },
      );
    });

  if (state.name === "done") return <ExplanationPanel explanation={state.explanation} />;

  return (
    <div className="flex flex-col gap-2">
      <Button
        type="button"
        variant="outline"
        size="sm"
        className="self-start"
        onClick={ask}
        disabled={pending}
      >
        {pending ? (
          <LoaderCircle aria-hidden className="animate-spin" data-icon="inline-start" />
        ) : (
          <Sparkles aria-hidden data-icon="inline-start" />
        )}
        {pending ? "Reading your notes…" : "Explain from my notes"}
      </Button>
      {state.name === "error" && (
        <p role="alert" className="text-muted-foreground text-sm">
          {state.message}
        </p>
      )}
    </div>
  );
}

function ExplanationPanel({ explanation }: { explanation: ExplanationReply }) {
  const { citation } = explanation;
  return (
    <section
      aria-label="Explanation from your notes"
      className="bg-card flex flex-col gap-3 rounded-xl border p-4 text-sm"
    >
      <p className="text-primary flex items-center gap-1.5 text-xs font-semibold">
        <Sparkles aria-hidden className="size-3.5" /> From your notes
      </p>
      {explanation.supported ? (
        <>
          <p className="leading-relaxed">{explanation.explanation}</p>
          <figure className="border-notes rounded-r-lg border-l-4 py-1 pl-3">
            <blockquote className="italic">“{explanation.quote}”</blockquote>
            <figcaption className="text-muted-foreground mt-1 flex items-center gap-1 text-xs">
              <BookOpen aria-hidden className="size-3 shrink-0" />
              {citation.title}
              {citation.page !== undefined && `, page ${citation.page}`}
            </figcaption>
          </figure>
        </>
      ) : (
        <p className="leading-relaxed">
          Your notes don’t say enough to explain why “{explanation.your_answer}” is wrong. The
          answer is “{explanation.correct_answer}”. It’s worth adding a line about it to “
          {citation.title}”.
        </p>
      )}
      <p className="text-muted-foreground border-t pt-2 text-xs">
        Written by AI from your notes only. The quote is checked against your notes.
      </p>
    </section>
  );
}
