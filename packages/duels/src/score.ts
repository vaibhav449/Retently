/** One settled answer, as scoring sees it. */
export interface ScoredAnswer {
  correct: boolean;
  latencyMs: number;
  /** Both players marked the question as wrong: it does not count. */
  voided: boolean;
}

export interface Tally {
  score: number;
  totalMs: number;
}

/** One point for each right answer, and the time of every answer that counts. */
export function tally(answers: readonly ScoredAnswer[]): Tally {
  let score = 0;
  let totalMs = 0;
  for (const answer of answers) {
    if (answer.voided) continue;
    if (answer.correct) score += 1;
    totalMs += answer.latencyMs;
  }
  return { score, totalMs };
}

export interface FinalPlayer {
  slot: number;
  finished: boolean;
  tally: Tally;
}

export type Result =
  | { outcome: "win" | "walkover"; winnerSlot: number }
  | { outcome: "draw" | "no_contest"; winnerSlot: null };

/**
 * The result of a duel that is over. More points win; on equal points the lower total time wins.
 * When only one player finished in time, that player wins; when neither did, nobody does.
 */
export function resultOf(players: readonly FinalPlayer[]): Result {
  const finished = players.filter((player) => player.finished);
  const [a, b] = finished;
  if (a === undefined) return { outcome: "no_contest", winnerSlot: null };
  if (b === undefined) return { outcome: "walkover", winnerSlot: a.slot };
  const ahead = a.tally.score - b.tally.score || b.tally.totalMs - a.tally.totalMs;
  if (ahead === 0) return { outcome: "draw", winnerSlot: null };
  return { outcome: "win", winnerSlot: ahead > 0 ? a.slot : b.slot };
}
