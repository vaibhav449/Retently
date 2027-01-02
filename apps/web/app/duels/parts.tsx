import type { DuelDifficulty, DuelPurpose } from "@repo/contracts";
import { BookOpen, Clock3, Gauge, GraduationCap, PartyPopper, Sparkles } from "lucide-react";
import type { ReactNode } from "react";
import { hue } from "@/lib/sections";
import { DIFFICULTY_LABEL } from "./text";

// Small pieces the duel screens share. Usable from server and client components.

export const DUEL_HUE = "var(--duels)";

/** The main button's colours in this section. */
export const DUEL_BUTTON = "bg-duels hover:bg-duels/90 text-white dark:text-[#0b0d17]";

interface Setup {
  difficulty: DuelDifficulty;
  purpose: DuelPurpose;
  exam: string | null;
  seconds_per_question: number;
}

/** "Medium · GATE Computer Science · 60 s a question", as chips. */
export function SetupChips({
  duel,
  withNotes = false,
  similarNotes = false,
}: {
  duel: Setup;
  withNotes?: boolean;
  similarNotes?: boolean;
}) {
  return (
    <ul className="flex flex-wrap gap-1.5" aria-label="How this duel is played">
      <Chip icon={<Gauge aria-hidden className="size-3.5" />}>
        {DIFFICULTY_LABEL[duel.difficulty]}
      </Chip>
      <Chip
        icon={
          duel.purpose === "exam" ? (
            <GraduationCap aria-hidden className="size-3.5" />
          ) : (
            <PartyPopper aria-hidden className="size-3.5" />
          )
        }
      >
        {duel.exam ?? "For fun"}
      </Chip>
      <Chip icon={<Clock3 aria-hidden className="size-3.5" />}>
        {duel.seconds_per_question} s a question
      </Chip>
      {withNotes && (
        <Chip icon={<BookOpen aria-hidden className="size-3.5" />}>Uses both your notes</Chip>
      )}
      {similarNotes && (
        <Chip icon={<Sparkles aria-hidden className="size-3.5" />}>Similar notes</Chip>
      )}
    </ul>
  );
}

function Chip({ icon, children }: { icon: ReactNode; children: ReactNode }) {
  return (
    <li className="hue-chip" style={hue(DUEL_HUE)}>
      {icon}
      {children}
    </li>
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
