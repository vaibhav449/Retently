"use client";

import { type NoteCheck, noteCheckSchema, type NoteFinding } from "@repo/contracts";
import { LoaderCircle } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Panel, PanelBody, PanelFoot, PanelHead } from "@/components/panel";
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
    <Panel aria-labelledby="check-notes">
      <PanelHead id="check-notes" title="Check for mistakes" />
      <PanelBody className="divide-y">
        <div className="flex flex-col gap-3 p-3 text-sm">
          <p className="text-muted-foreground">
            AI reads your {onFix ? "note" : "PDF"} and points out what looks wrong. You decide what
            to change.
          </p>
          <Button
            type="button"
            variant="outline"
            onClick={() => void run()}
            disabled={disabled || busy}
          >
            {busy && <LoaderCircle aria-hidden className="animate-spin" />}
            {busy ? "Checking…" : `Check my ${onFix ? "notes" : "PDF"}`}
          </Button>
          <div aria-live="polite" className="flex flex-col gap-1 empty:hidden">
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
              <p className="text-muted-foreground">
                {plural(fixed, "sentence")} corrected in your note. Ctrl+Z in the note undoes it.
              </p>
            )}
            {message && (
              <p role="alert" className="text-destructive">
                {message}
              </p>
            )}
          </div>
        </div>
        {findings.length > 0 && (
          <ul className="divide-y">
            {findings.map((finding) => (
              <li key={finding.id} className="flex flex-col gap-2.5 p-3 text-sm">
                <blockquote className="border-fading border-s-2 ps-2.5 font-medium wrap-break-word">
                  “{finding.quote}”
                  {finding.page !== null && (
                    <span className="text-muted-foreground block text-[0.8125rem] font-normal">
                      Page {finding.page}
                    </span>
                  )}
                </blockquote>
                <p className="text-muted-foreground">{finding.problem}</p>
                <p className="wrap-break-word">
                  <span className="text-muted-foreground block text-[0.8125rem]">Suggested</span>
                  {finding.correction}
                </p>
                <div className="flex gap-1.5">
                  {onFix && (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => fix(finding)}
                      disabled={disabled || busy}
                    >
                      Fix it
                    </Button>
                  )}
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => void ignore(finding)}
                    disabled={busy}
                  >
                    Ignore
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </PanelBody>
      {started && (
        <PanelFoot>
          AI can be wrong and can miss mistakes. Check anything important in your textbook.
        </PanelFoot>
      )}
    </Panel>
  );
}
