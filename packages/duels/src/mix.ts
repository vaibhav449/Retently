import { DUEL_QUESTION_COUNT } from "@repo/contracts";
import { DUEL } from "./config";

/** How many questions to take from each note and how many general ones. */
export interface Mix {
  perNote: number;
  general: number;
}

/**
 * Fair to both: the same number from each note, and general questions for the rest. `usable` is how
 * many good questions each note gave; null when there are not two notes, which makes all ten general.
 */
export function mixOf(usable: readonly [number, number] | null): Mix {
  const perNote = usable === null ? 0 : Math.min(DUEL.perNote, usable[0], usable[1]);
  return { perNote, general: DUEL_QUESTION_COUNT - 2 * perNote };
}
