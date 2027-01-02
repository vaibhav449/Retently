"use client";

import type { AskReply } from "@repo/contracts";
import { LoaderCircle } from "lucide-react";
import { type FormEvent, useState, useTransition } from "react";
import { Panel, PanelBody, PanelFoot, PanelHead } from "@/components/panel";
import { Quote } from "@/components/quote";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { askMyNotes } from "@/lib/ask-action";

/** The question box and the answers of this visit, newest first. Nothing is stored. */
export function AskForm() {
  const [question, setQuestion] = useState("");
  const [replies, setReplies] = useState<AskReply[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function submit(event: FormEvent) {
    event.preventDefault();
    if (pending) return;
    setError(null);
    startTransition(async () => {
      try {
        const outcome = await askMyNotes(question);
        if (outcome.ok) {
          setReplies((earlier) => [outcome.reply, ...earlier]);
          setQuestion("");
        } else {
          setError(outcome.message);
        }
      } catch {
        setError("Couldn’t reach the server. Check your connection and try again.");
      }
    });
  }

  return (
    <div className="flex flex-col gap-6">
      <form onSubmit={submit} className="flex flex-col gap-2 sm:flex-row">
        <Input
          aria-label="Your question"
          placeholder="Why do video calls use UDP?"
          value={question}
          onChange={(event) => setQuestion(event.target.value)}
          minLength={3}
          maxLength={500}
          required
          readOnly={pending}
        />
        <Button type="submit" size="lg" disabled={pending}>
          {pending && <LoaderCircle aria-hidden className="animate-spin" />}
          {pending ? "Reading your notes…" : "Ask"}
        </Button>
      </form>
      {error && (
        <p role="alert" className="text-destructive text-sm">
          {error}
        </p>
      )}
      <ol aria-live="polite" aria-label="Answers" className="flex flex-col gap-5">
        {replies.map((reply, i) => (
          <li key={replies.length - i}>
            <Answer reply={reply} />
          </li>
        ))}
      </ol>
    </div>
  );
}

function Answer({ reply }: { reply: AskReply }) {
  return (
    <Panel>
      <PanelHead title={<span className="wrap-break-word">{reply.question}</span>} />
      <PanelBody className="flex flex-col gap-4 p-4 text-[0.9375rem] leading-relaxed sm:p-5">
        {reply.answer === null ? (
          <p className="text-muted-foreground">
            Your notes don’t cover this. Try other words, or add it to a note.
          </p>
        ) : (
          <>
            <p className="wrap-break-word">{reply.answer}</p>
            <ul aria-label="From your notes" className="flex flex-col gap-3 text-sm">
              {reply.sources.map((source) => (
                <li key={`${source.href} ${source.quote}`}>
                  <Quote title={source.title} page={source.page} href={source.href}>
                    “{source.quote}”
                  </Quote>
                </li>
              ))}
            </ul>
          </>
        )}
      </PanelBody>
      {reply.answer !== null && (
        <PanelFoot>
          Written by AI from your notes only. Each quote is checked against your notes.
        </PanelFoot>
      )}
    </Panel>
  );
}
