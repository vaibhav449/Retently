"use client";

import type { AskReply } from "@repo/contracts";
import { BookOpen, LoaderCircle, Search, Sparkles } from "lucide-react";
import Link from "next/link";
import { type FormEvent, useState, useTransition } from "react";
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
      <form onSubmit={submit} className="flex flex-col gap-3 sm:flex-row">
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
          {pending ? <LoaderCircle aria-hidden className="animate-spin" /> : <Search aria-hidden />}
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
    <article className="study-panel flex flex-col gap-4">
      <h2 className="font-display text-xl font-bold wrap-break-word">{reply.question}</h2>
      {reply.answer === null ? (
        <p className="text-muted-foreground leading-relaxed">
          Your notes don’t cover this. Try other words, or add it to a note.
        </p>
      ) : (
        <>
          <p className="leading-relaxed wrap-break-word">{reply.answer}</p>
          <ul aria-label="From your notes" className="flex flex-col gap-3">
            {reply.sources.map((source) => (
              <li
                key={`${source.href} ${source.quote}`}
                className="border-notes rounded-r-lg border-l-4 py-1 pl-3 text-sm"
              >
                <blockquote className="italic wrap-break-word">“{source.quote}”</blockquote>
                <Link
                  href={source.href}
                  className="text-muted-foreground hover:text-foreground mt-1 inline-flex items-center gap-1 text-xs underline-offset-2 hover:underline"
                >
                  <BookOpen aria-hidden className="size-3 shrink-0" />
                  {source.title}
                  {source.page !== null && `, page ${source.page}`}
                </Link>
              </li>
            ))}
          </ul>
          <p className="text-muted-foreground flex items-center gap-1.5 border-t pt-2 text-xs">
            <Sparkles aria-hidden className="size-3 shrink-0" />
            Written by AI from your notes only. Each quote is checked against your notes.
          </p>
        </>
      )}
    </article>
  );
}
