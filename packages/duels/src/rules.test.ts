import { describe, expect, it } from "vitest";
import { CODE_LENGTH, newCode, readCode } from "./code";
import { mixOf } from "./mix";
import { displayName } from "./names";
import { resultOf, type ScoredAnswer, tally } from "./score";

describe("codes", () => {
  it("makes codes that read back as themselves", () => {
    for (let i = 0; i < 200; i++) {
      const code = newCode();
      expect(code).toHaveLength(CODE_LENGTH);
      expect(code).not.toMatch(/[01OIL]/);
      expect(readCode(code)).toBe(code);
    }
  });

  it("reads a code however it was typed, and refuses what can't be one", () => {
    expect(readCode(" abcd-2345 ")).toBe("ABCD2345");
    expect(readCode("ABCD234")).toBeNull();
    expect(readCode("ABCD234O")).toBeNull();
    expect(readCode("../../etc")).toBeNull();
  });
});

describe("where the ten questions come from", () => {
  it.each([
    [null, { perNote: 0, general: 10 }],
    [[5, 5] as const, { perNote: 3, general: 4 }],
    [[3, 4] as const, { perNote: 3, general: 4 }],
    [[2, 5] as const, { perNote: 2, general: 6 }],
    [[5, 0] as const, { perNote: 0, general: 10 }],
  ])("%j usable questions per note gives %j", (usable, mix) => {
    expect(mixOf(usable)).toEqual(mix);
    expect(2 * mix.perNote + mix.general).toBe(10);
  });
});

describe("names", () => {
  it.each([
    ["Asha Kumar", "Asha K."],
    ["asha", "asha"],
    ["  Ravi  Shankar  Verma ", "Ravi V."],
    ["आशा कुमार", "आशा क."],
    ["", "A student"],
    ["9876543210", "A student"],
    ["Asha @asha.k on insta", "A student"],
    ["asha@example.com", "A student"],
  ])("%j is shown as %j", (name, shown) => {
    expect(displayName(name)).toBe(shown);
  });
});

const right = (latencyMs: number, voided = false): ScoredAnswer => ({
  correct: true,
  latencyMs,
  voided,
});
const wrong = (latencyMs: number): ScoredAnswer => ({ correct: false, latencyMs, voided: false });
const player = (slot: number, answers: ScoredAnswer[], finished = true) => ({
  slot,
  finished,
  tally: tally(answers),
});

describe("the result", () => {
  it("gives it to more right answers, however slow", () => {
    expect(
      resultOf([
        player(1, [right(19_000), right(19_000)]),
        player(2, [right(1_000), wrong(1_000)]),
      ]),
    ).toEqual({ outcome: "win", winnerSlot: 1 });
  });

  it("gives equal points to the faster player, counting a timeout as the full limit", () => {
    const timeout = wrong(20_000);
    expect(
      resultOf([player(1, [right(5_000), timeout]), player(2, [right(9_000), wrong(9_000)])]),
    ).toEqual({ outcome: "win", winnerSlot: 2 });
  });

  it("is a draw on equal points and equal time", () => {
    expect(resultOf([player(1, [right(5_000)]), player(2, [right(5_000)])])).toEqual({
      outcome: "draw",
      winnerSlot: null,
    });
  });

  it("does not count a removed question, for points or for time", () => {
    expect(tally([right(4_000), right(9_000, true), wrong(1_000)])).toEqual({
      score: 1,
      totalMs: 5_000,
    });
  });

  it("gives it to the only player who finished, even with fewer points", () => {
    expect(
      resultOf([player(1, [wrong(1_000)]), player(2, [right(1_000), right(1_000)], false)]),
    ).toEqual({ outcome: "walkover", winnerSlot: 1 });
  });

  it("has no result when neither finished", () => {
    expect(resultOf([player(1, [], false), player(2, [], false)])).toEqual({
      outcome: "no_contest",
      winnerSlot: null,
    });
  });
});
