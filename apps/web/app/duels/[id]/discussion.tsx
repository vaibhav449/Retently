"use client";

import { type Duel, DUEL_SUBJECT_MAX } from "@repo/contracts";
import Link from "next/link";
import { type FormEvent, type ReactNode, useId, useState } from "react";
import { Panel, PanelBody, PanelHead } from "@/components/panel";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input, Select } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { failureText } from "@/lib/duel-client";
import { LocalTime } from "../local-time";
import { Problem } from "../parts";
import { plural } from "../text";
import { type Act, ActionButton } from "./action";

/** Talking about the duel: the invitation, its answer, and the way into the room. */
export function Discussion({ duel, act }: { duel: Duel; act: Act }) {
  const { discussion, opponent } = duel;
  const name = opponent?.name ?? "your opponent";
  const about = duel.results?.find((question) => question.id === discussion?.question_id);
  const subject = discussion && (
    <p className="text-sm">
      <strong className="font-medium break-words">“{discussion.subject}”</strong>
      {about && <span className="text-muted-foreground"> · question {about.position}</span>}
    </p>
  );

  return (
    <>
      {discussion?.status === "accepted" && (
        <Topic title={`Your discussion with ${name}`}>
          {subject}
          <Link
            href={`/duels/${duel.id}/room`}
            className={buttonVariants({ className: "self-start" })}
          >
            Open the room
            {discussion.unread > 0 && ` · ${plural(discussion.unread, "new message")}`}
          </Link>
        </Topic>
      )}
      {discussion?.status === "invited" && !discussion.from_you && (
        <Topic title={`${name} wants to discuss this duel`}>
          {subject}
          <p className="text-muted-foreground text-sm">
            Accepting opens a room for the two of you, next to these ten questions. Open until{" "}
            <LocalTime iso={discussion.respond_by} />.
          </p>
          <div className="flex flex-wrap gap-2">
            <ActionButton
              label="Accept"
              variant="default"
              onClick={() => act("discussion/answer", { accept: true })}
            />
            <ActionButton
              label="No, thanks"
              variant="outline"
              onClick={() => act("discussion/answer", { accept: false })}
            />
          </div>
        </Topic>
      )}
      {discussion?.status === "invited" && discussion.from_you && (
        <Topic title={`You invited ${name} to discuss`}>
          {subject}
          <p className="text-muted-foreground text-sm">
            They can answer until <LocalTime iso={discussion.respond_by} />.
          </p>
        </Topic>
      )}
      {(discussion?.status === "declined" || discussion?.status === "expired") &&
        discussion.from_you && (
          <p className="text-muted-foreground text-sm">
            {discussion.status === "declined"
              ? `${name} doesn't want to discuss this duel.`
              : "Your invitation to discuss ran out."}
          </p>
        )}
      {duel.can_invite && <InviteForm duel={duel} name={name} act={act} />}
    </>
  );
}

function Topic({ title, children }: { title: string; children: ReactNode }) {
  return (
    <Panel>
      <PanelHead title={title} />
      <PanelBody className="flex flex-col gap-3 p-4">{children}</PanelBody>
    </Panel>
  );
}

function InviteForm({ duel, name, act }: { duel: Duel; name: string; act: Act }) {
  const [subject, setSubject] = useState("");
  const [questionId, setQuestionId] = useState("");
  const [sending, setSending] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const subjectId = useId();
  const selectId = useId();

  async function send(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSending(true);
    setProblem(null);
    try {
      await act("discussion", { subject, question_id: questionId || null });
    } catch (error) {
      setProblem(failureText(error));
      setSending(false);
    }
  }

  return (
    <Topic title={`Discuss it with ${name}`}>
      <p className="text-muted-foreground text-sm">
        Say what you want to talk about. If they accept, you both get a room with these questions.
      </p>
      <form onSubmit={(event) => void send(event)} className="flex flex-col gap-4">
        <div className="grid gap-4 sm:grid-cols-[1.4fr_1fr]">
          <div className="flex flex-col gap-2">
            <Label htmlFor={subjectId}>Subject</Label>
            <Input
              id={subjectId}
              value={subject}
              onChange={(event) => setSubject(event.target.value)}
              placeholder="Why is the answer to question 3 Round Robin?"
              minLength={3}
              maxLength={DUEL_SUBJECT_MAX}
              autoComplete="off"
              required
            />
          </div>
          <div className="flex flex-col gap-2">
            <Label htmlFor={selectId}>Question (optional)</Label>
            <Select
              id={selectId}
              value={questionId}
              onChange={(event) => setQuestionId(event.target.value)}
            >
              <option value="">The whole duel</option>
              {duel.results?.map((question) => (
                <option key={question.id} value={question.id}>
                  {question.position}. {question.prompt}
                </option>
              ))}
            </Select>
          </div>
        </div>
        {problem && <Problem>{problem}</Problem>}
        <Button type="submit" className="self-start" disabled={sending}>
          {sending ? "Sending…" : "Send the invitation"}
        </Button>
      </form>
    </Topic>
  );
}
