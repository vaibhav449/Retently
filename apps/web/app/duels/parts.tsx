import type { DuelDifficulty, DuelPurpose } from "@repo/contracts";
import type { ReactNode } from "react";
import { DIFFICULTY_LABEL } from "./text";

// Small pieces the duel screens share. Usable from server and client components.

interface Setup {
  difficulty: DuelDifficulty;
  purpose: DuelPurpose;
  exam: string | null;
  seconds_per_question: number;
}

/** "Medium · GATE Computer Science · 60 s a question". */
export function SetupLine({
  duel,
  withNotes = false,
  similarNotes = false,
}: {
  duel: Setup;
  withNotes?: boolean;
  similarNotes?: boolean;
}) {
  return (
    <ul
      aria-label="How this duel is played"
      // The dot belongs to the item before it, so that no line starts with one.
      className="text-muted-foreground flex flex-wrap text-sm [&>li:not(:last-child)]:after:mx-1.5 [&>li:not(:last-child)]:after:content-['·']"
    >
      <li>{DIFFICULTY_LABEL[duel.difficulty]}</li>
      <li>{duel.exam ?? "For fun"}</li>
      <li>{duel.seconds_per_question} s a question</li>
      {withNotes && <li>Uses both your notes</li>}
      {similarNotes && <li>Similar notes</li>}
    </ul>
  );
}

/** A refusal or a failure, read out when it appears. */
export function Problem({ children }: { children: ReactNode }) {
  return (
    <p role="alert" className="text-destructive text-sm">
      {children}
    </p>
  );
}
