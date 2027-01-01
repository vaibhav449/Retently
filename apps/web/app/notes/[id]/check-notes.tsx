"use client";

import { type NoteCheck, noteCheckSchema, type NoteFinding } from "@repo/contracts";
import { Check, LoaderCircle, SearchCheck, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";

interface CheckNotesProps {
  sourceId: string;
  /** What is known already, so findings survive a reload without paying again. */
  initial: NoteCheck;
  /** Saves pending edits first, so the text on screen is what gets checked. A PDF has none. */
  flush?: () => Promise<boolean>;
  /** Puts the correction in the note; false when the sentence is gone. A PDF can't be edited. */
  onFix?: (finding: NoteFinding) => boolean;
  disabled?: boolean;
}

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

/** Google is often busy, or its calls-per-minute limit is hit, for a few seconds: try again. */
const MAX_RETRIES = 3;
const RETRY_MS = 8_000;

const STOPPED = {
  budget: "You’ve used today’s AI allowance. The rest can be checked tomorrow.",
  failed: "Some of this couldn’t be checked just now. Wait a minute, then click again to continue.",
  unsaved: "Your latest edits couldn’t be saved, so nothing was checked.",
} as const;

/**
 * "Check my notes": the AI reads the note part by part and lists statements that look wrong. It
 * only advises. The student fixes or ignores each one.
 */
export function CheckNotes({
  sourceId,
  initial,
  flush = () => Promise.resolve(true),
  onFix,
  disabled = false,
}: CheckNotesProps) {
  const router = useRouter();
  const [check, setCheck] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [fixed, setFixed] = useState(0);
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  async function run() {
    setBusy(true);
    setMessage(null);
    setFixed(0);
    try {
      if (!(await flush())) {
        setMessage(STOPPED.unsaved);
        return;
      }
      let read = -1;
      let retries = 0;
      // Each answer covers a few more parts. Leaving the page stops asking; what was read is kept.
      while (mounted.current) {
        const response = await fetch(`/api/sources/${sourceId}/check`, { method: "POST" });
        if (response.status === 401) {
          router.replace("/login");
          return;
        }
        if (!response.ok) throw new Error(`Note check answered ${response.status}`);
        const next = noteCheckSchema.parse(await response.json());
        setCheck(next);
        if (next.status === "done") return;
        if (next.status === "budget") {
          setMessage(STOPPED.budget);
          return;
        }
        if (next.status === "failed" || next.checked <= read) {
          if (retries === MAX_RETRIES) {
            setMessage(STOPPED.failed);
            return;
          }
          retries++;
          await new Promise((resolve) => setTimeout(resolve, RETRY_MS));
        } else {
          retries = 0;
        }
        read = next.checked;
      }
    } catch (error) {
      console.error(error);
      setMessage(STOPPED.failed);
    } finally {
      setBusy(false);
    }
  }

  const remove = (id: string) =>
    setCheck((current) => ({
      ...current,
      findings: current.findings.filter((finding) => finding.id !== id),
    }));

  function fix(finding: NoteFinding) {
    if (onFix?.(finding)) {
      setMessage(null);
      setFixed((count) => count + 1);
      remove(finding.id);
    } else {
      setMessage("That sentence isn’t in your note any more, so there was nothing to replace.");
    }
  }

  async function ignore(finding: NoteFinding) {
    setMessage(null);
    remove(finding.id);
    try {
      const response = await fetch(`/api/findings/${finding.id}`, { method: "DELETE" });
      // 404: already gone, which is what was asked for.
      if (!response.ok && response.status !== 404) throw new Error(`answered ${response.status}`);
    } catch (error) {
      console.error(error);
      setCheck((current) => ({ ...current, findings: [...current.findings, finding] }));
      setMessage("Couldn’t ignore that one. Try again.");
    }
  }

  const { findings, checked, total } = check;
  const started = checked > 0;
  return (
    <section aria-labelledby="check-notes" className="study-panel flex flex-col gap-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-col gap-0.5">
          <h2 id="check-notes" className="font-display text-xl font-bold">
            Check for mistakes
          </h2>
          <p className="text-muted-foreground text-sm">
            AI reads your {onFix ? "note" : "PDF"} and points out what looks wrong. You decide what
            to change.
          </p>
        </div>
        <Button
          type="button"
          size="lg"
          variant="outline"
          onClick={() => void run()}
          disabled={disabled || busy}
        >
          {busy ? (
            <LoaderCircle aria-hidden className="animate-spin" />
          ) : (
            <SearchCheck aria-hidden />
          )}
          {busy ? "Checking…" : `Check my ${onFix ? "notes" : "PDF"}`}
        </Button>
      </div>

      <div aria-live="polite" className="flex flex-col gap-1 text-sm empty:hidden">
        {busy && total > 0 && (
          <p className="text-muted-foreground tabular-nums">
            {checked} of {plural(total, "passage")} read
          </p>
        )}
        {!busy && started && (
          <p>
            {findings.length > 0
              ? `${plural(findings.length, "sentence")} worth checking.`
              : fixed > 0
                ? "Nothing left to fix."
                : "Nothing flagged in what was read."}{" "}
            {checked < total && (
              <span className="text-muted-foreground">
                {plural(total - checked, "passage")} not checked yet.
              </span>
            )}
          </p>
        )}
        {fixed > 0 && (
          <p className="text-solid">
            {plural(fixed, "sentence")} corrected in your note. Ctrl+Z in the note undoes it.
          </p>
        )}
        {message && (
          <p role="alert" className="text-destructive">
            {message}
          </p>
        )}
      </div>

      {findings.length > 0 && (
        <ul className="flex flex-col gap-3">
          {findings.map((finding) => (
            <li
              key={finding.id}
              className="border-fading/30 bg-fading/5 flex flex-col gap-2 rounded-xl border p-4 text-sm"
            >
              <blockquote className="font-medium">“{finding.quote}”</blockquote>
              {finding.page !== null && (
                <p className="text-muted-foreground text-xs">Page {finding.page}</p>
              )}
              <p className="text-muted-foreground leading-relaxed">{finding.problem}</p>
              <p className="border-solid/60 rounded-r-lg border-l-4 py-1 pl-3">
                <span className="text-solid block text-xs font-semibold">Suggested</span>
                {finding.correction}
              </p>
              <div className="flex gap-2 pt-1">
                {onFix && (
                  <Button size="sm" onClick={() => fix(finding)} disabled={disabled || busy}>
                    <Check aria-hidden /> Fix it
                  </Button>
                )}
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => void ignore(finding)}
                  disabled={busy}
                >
                  <X aria-hidden /> Ignore
                </Button>
              </div>
            </li>
          ))}
        </ul>
      )}
      {started && (
        <p className="text-muted-foreground text-xs">
          AI can be wrong and can miss mistakes. Check anything important in your textbook.
        </p>
      )}
    </section>
  );
}
