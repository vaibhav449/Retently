"use client";

import type { ReportReason } from "@repo/contracts";
import { type FormEvent, useId, useState } from "react";
import { Panel, PanelBody, PanelHead } from "@/components/panel";
import { Button } from "@/components/ui/button";
import { Select, Textarea } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { call, failureText } from "@/lib/duel-client";
import { Problem } from "../parts";
import { REPORT_REASONS } from "../text";
import { ActionButton } from "./action";

/** Block and report. In the room a report can be about one message (`about`). */
export function Safety({
  duelId,
  opponent,
  blocked,
  about = null,
  onAboutDone,
  onChange,
}: {
  duelId: string;
  opponent: string;
  blocked: boolean;
  about?: { seq: number; body: string } | null;
  onAboutDone?: () => void;
  /** After a block, an unblock or a report: reads the page's data again. */
  onChange: (blocked: boolean) => Promise<void>;
}) {
  const [reporting, setReporting] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [reported, setReported] = useState(false);
  const path = `/api/duels/${duelId}/block`;

  async function setBlocked(block: boolean) {
    await call(path, null, { method: block ? "POST" : "DELETE" });
    setConfirming(false);
    await onChange(block);
  }

  function close() {
    setReporting(false);
    onAboutDone?.();
  }

  return (
    <section className="flex flex-col gap-3" aria-label={`Block or report ${opponent}`}>
      {reported && (
        <p role="status" className="text-sm">
          Thank you. We&apos;ll look at your report. {opponent} can no longer reach you.
        </p>
      )}
      {reporting || about ? (
        <ReportForm
          key={about?.seq ?? "player"}
          duelId={duelId}
          opponent={opponent}
          about={about}
          onCancel={close}
          onSent={async () => {
            setReported(true);
            close();
            await onChange(true);
          }}
        />
      ) : confirming ? (
        <div className="flex flex-col gap-3">
          <p className="text-sm">
            Block {opponent}? You won&apos;t be matched again, and neither of you can write in your
            room. They aren&apos;t told.
          </p>
          <div className="flex gap-2">
            <ActionButton
              label={`Block ${opponent}`}
              variant="destructive"
              onClick={() => setBlocked(true)}
            />
            <Button variant="outline" onClick={() => setConfirming(false)}>
              Cancel
            </Button>
          </div>
        </div>
      ) : (
        <div className="-ms-2.5 flex flex-wrap items-center gap-1">
          {blocked ? (
            <ActionButton
              label={`Unblock ${opponent}`}
              variant="outline"
              onClick={() => setBlocked(false)}
            />
          ) : (
            <Button variant="ghost" size="sm" onClick={() => setConfirming(true)}>
              Block {opponent}
            </Button>
          )}
          <Button variant="ghost" size="sm" onClick={() => setReporting(true)}>
            Report {opponent}
          </Button>
        </div>
      )}
    </section>
  );
}

function ReportForm({
  duelId,
  opponent,
  about,
  onCancel,
  onSent,
}: {
  duelId: string;
  opponent: string;
  about: { seq: number; body: string } | null;
  onCancel: () => void;
  onSent: () => Promise<void>;
}) {
  const [reason, setReason] = useState<ReportReason | "">("");
  const [details, setDetails] = useState("");
  const [sending, setSending] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const reasonId = useId();
  const detailsId = useId();

  async function send(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSending(true);
    setProblem(null);
    try {
      await call(`/api/duels/${duelId}/report`, null, {
        method: "POST",
        body: { reason, details, message_seq: about?.seq ?? null },
      });
      await onSent();
    } catch (error) {
      setProblem(failureText(error));
      setSending(false);
    }
  }

  return (
    <form onSubmit={(event) => void send(event)} aria-label="Report">
      <Panel>
        <PanelHead title={about ? "Report this message" : `Report ${opponent}`} />
        <PanelBody className="flex flex-col gap-4 p-4">
          {about && (
            <blockquote className="border-input border-s-2 ps-3 text-sm break-words">
              {about.body}
            </blockquote>
          )}
          <div className="flex max-w-md flex-col gap-2">
            <Label htmlFor={reasonId}>What is wrong?</Label>
            <Select
              id={reasonId}
              value={reason}
              onChange={(event) => setReason(event.target.value as ReportReason)}
              required
            >
              <option value="" disabled>
                Choose a reason
              </option>
              {Object.entries(REPORT_REASONS).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </Select>
          </div>
          <div className="flex flex-col gap-2">
            <Label htmlFor={detailsId}>Anything else? (optional)</Label>
            <Textarea
              id={detailsId}
              value={details}
              onChange={(event) => setDetails(event.target.value)}
              maxLength={1000}
              rows={3}
            />
          </div>
          <p className="text-muted-foreground text-sm">
            {about
              ? "We get a copy of this message and the few before it."
              : "We get a copy of this duel's topic and their name."}{" "}
            Reporting also blocks {opponent} for you. They aren&apos;t told who reported them.
          </p>
          {problem && <Problem>{problem}</Problem>}
          <div className="flex gap-2">
            <Button type="submit" variant="destructive" disabled={sending}>
              {sending ? "Sending…" : "Send the report"}
            </Button>
            <Button variant="outline" onClick={onCancel}>
              Cancel
            </Button>
          </div>
        </PanelBody>
      </Panel>
    </form>
  );
}
