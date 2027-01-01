import { duelSummaryFixture } from "@repo/contracts/fixtures";
import { describe, expect, it } from "vitest";
import { duration, outcomeDetail, outcomeTitle, summaryLine } from "./text";

describe("duration", () => {
  it("shows minutes only when there are some", () => {
    expect([0, 44_600, 60_000, 185_400].map(duration)).toEqual([
      "0 s",
      "45 s",
      "1 min 0 s",
      "3 min 5 s",
    ]);
  });
});

describe("the result", () => {
  const you = { score: 7, total_ms: 90_000 };

  it("names who won, and how", () => {
    expect(outcomeTitle("lost", "Ravi V.")).toBe("Ravi V. won.");
    expect(outcomeDetail("won", you, { score: 5, total_ms: 10_000 })).toBe("7 to 5.");
  });

  it("explains a tie that time decided, but not a real draw", () => {
    const same = { score: 7, total_ms: 80_000 };
    expect(outcomeDetail("lost", you, same)).toBe(
      "7 to 7, decided by time: you took 1 min 30 s, they took 1 min 20 s.",
    );
    expect(outcomeDetail("draw", you, { ...you })).toBe("7 to 7.");
  });

  it("does not show a score nobody earned", () => {
    expect(outcomeDetail("won_walkover", you, null)).toBe("You got 7 right.");
  });
});

describe("summaryLine", () => {
  const line = (over: object) => summaryLine({ ...duelSummaryFixture, ...over });

  it("says what the student can do, or what they wait for", () => {
    expect(line({ answered: 0 })).toBe("Ready to play");
    expect(line({ answered: 4 })).toBe("4 of 10 answered");
    expect(line({ answered: 10 })).toBe("Waiting for Ravi V. to play");
    expect(line({ answered: 10, opponent: null })).toBe("Waiting for an opponent");
    expect(line({ status: "waiting", listed: true })).toBe("Looking for an opponent");
  });

  it("puts an invitation first, and the score with the result", () => {
    const finished = { status: "finished", outcome: "won", score: { you: 8, opponent: 7 } };
    expect(line(finished)).toBe("You won! 8 to 7");
    expect(line({ ...finished, invited: true })).toBe("Ravi V. wants to discuss this duel");
    expect(line({ ...finished, outcome: "no_contest" })).toBe("Nobody finished in time.");
  });
});
