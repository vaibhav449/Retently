import type {
  DuelDifficulty,
  DuelFailure,
  DuelOutcome,
  DuelPlayer,
  DuelSummary,
  ReportReason,
} from "@repo/contracts";

export const DIFFICULTY_LABEL: Record<DuelDifficulty, string> = {
  easy: "Easy",
  medium: "Medium",
  hard: "Hard",
};

export const FAILURE_TEXT: Record<DuelFailure, string> = {
  unavailable: "We couldn't write the questions this time.",
  topic_refused: "We can't make a quiz on this topic. Start a new duel with another one.",
  budget: "Today's AI allowance is used up. Try again tomorrow.",
};

export const REPORT_REASONS: Record<ReportReason, string> = {
  harassment: "Insults or threats",
  sexual_content: "Sexual content",
  hate: "Hate",
  spam: "Spam or advertising",
  appears_underage: "Seems to be under 18",
  fake_profile: "Pretends to be someone else",
  other: "Something else",
};

/** "3 min 5 s", or "45 s". */
export function duration(ms: number): string {
  const seconds = Math.round(ms / 1000);
  const minutes = Math.floor(seconds / 60);
  return minutes > 0 ? `${minutes} min ${seconds % 60} s` : `${seconds} s`;
}

export const plural = (n: number, word: string): string => `${n} ${word}${n === 1 ? "" : "s"}`;

/** The headline of a finished duel. */
export function outcomeTitle(outcome: DuelOutcome, opponent: string): string {
  switch (outcome) {
    case "won":
      return "You won!";
    case "lost":
      return `${opponent} won.`;
    case "draw":
      return "It's a draw.";
    case "won_walkover":
      return "You win: only you finished.";
    case "lost_walkover":
      return `${opponent} wins: only they finished.`;
    case "no_contest":
      return "Nobody finished in time.";
  }
}

/** One sentence under the headline: why it ended like that. */
export function outcomeDetail(
  outcome: DuelOutcome,
  you: Pick<DuelPlayer, "score" | "total_ms">,
  opponent: Pick<DuelPlayer, "score" | "total_ms"> | null,
): string {
  if (!opponent || outcome === "no_contest") return `You got ${you.score} right.`;
  const score = `${you.score} to ${opponent.score}`;
  const byTime = you.score === opponent.score && (outcome === "won" || outcome === "lost");
  const times = `you took ${duration(you.total_ms)}, they took ${duration(opponent.total_ms)}`;
  return byTime ? `${score}, decided by time: ${times}.` : `${score}.`;
}

/** What a duel in the list is waiting for, or how it ended. */
export function summaryLine(duel: DuelSummary): string {
  const opponent = duel.opponent ?? "Someone";
  if (duel.invited) return `${opponent} wants to discuss this duel`;
  switch (duel.status) {
    case "waiting":
      return duel.listed ? "Looking for an opponent" : "Waiting for your friend to join";
    case "writing":
      return "Writing the questions";
    case "failed":
      return "The questions could not be written";
    case "cancelled":
      return "Nobody joined in time";
    case "finished": {
      const score = duel.score ? `${duel.score.you} to ${duel.score.opponent}` : "";
      const title = duel.outcome ? outcomeTitle(duel.outcome, opponent) : "Finished";
      return duel.outcome === "no_contest" || !score ? title : `${title} ${score}`;
    }
    case "ready":
      if (duel.answered === 0) return "Ready to play";
      if (duel.answered < 10) return `${duel.answered} of 10 answered`;
      return duel.opponent ? `Waiting for ${duel.opponent} to play` : "Waiting for an opponent";
  }
}
