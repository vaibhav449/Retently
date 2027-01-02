"use client";

import { joinDuelResponseSchema } from "@repo/contracts";
import { Swords } from "lucide-react";
import { useRouter } from "next/navigation";
import { type FormEvent, useId, useState } from "react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { call, failureText } from "@/lib/duel-client";
import type { NoteOption } from "@/lib/duel-notes";
import { NoteSelect } from "../../note-select";
import { DUEL_BUTTON, Problem } from "../../parts";

/** Takes the second place. `notes` is null when the questions don't depend on a note. */
export function JoinForm({
  code,
  from,
  notes,
}: {
  code: string;
  from: string;
  notes: NoteOption[] | null;
}) {
  const router = useRouter();
  const [sourceId, setSourceId] = useState("");
  const [joining, setJoining] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const noteId = useId();
  const hintId = useId();

  async function join(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setJoining(true);
    setProblem(null);
    try {
      const { duel_id } = await call(
        `/api/duels/join/${encodeURIComponent(code)}`,
        joinDuelResponseSchema,
        { method: "POST", body: { source_id: sourceId || null } },
      );
      router.push(`/duels/${duel_id}`);
    } catch (error) {
      setProblem(failureText(error));
      setJoining(false);
    }
  }

  return (
    <form onSubmit={(event) => void join(event)} className="flex flex-col gap-5">
      {notes && (
        <div className="flex flex-col gap-2">
          <Label htmlFor={noteId}>Your note (optional)</Label>
          <NoteSelect
            id={noteId}
            notes={notes}
            value={sourceId}
            onChange={setSourceId}
            describedBy={hintId}
          />
          <p id={hintId} className="text-muted-foreground text-sm">
            {sourceId
              ? `3 questions will come from your note, 3 from ${from}'s, and 4 are general. ${from} sees the questions, never the note.`
              : `${from} picked a note. Pick one too, and 3 of the questions come from yours. Without it, all ten are general.`}
          </p>
        </div>
      )}
      {problem && <Problem>{problem}</Problem>}
      <Button type="submit" size="lg" className={`${DUEL_BUTTON} self-start`} disabled={joining}>
        <Swords aria-hidden />
        {joining ? "Joining…" : "Join the duel"}
      </Button>
    </form>
  );
}
