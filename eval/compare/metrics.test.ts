import { sm2V1 } from "@repo/scheduler";
import { describe, expect, it } from "vitest";
import { compareSchedulers, type LoggedAnswer, predictions, type StudentLog } from "./compare";
import { auc, brier, type Forecast, logLoss, reliabilityBins, rmseBins } from "./metrics";

const f = (p: number, y: 0 | 1): Forecast => ({ p, y });

describe("metrics", () => {
  it("log loss of a coin is ln 2, and a confident miss costs far more than a confident hit", () => {
    expect(logLoss([f(0.5, 1), f(0.5, 0)])).toBeCloseTo(Math.LN2, 10);
    expect(logLoss([f(0.9, 1)])).toBeCloseTo(-Math.log(0.9), 10);
    expect(logLoss([f(0.9, 0)])).toBeCloseTo(-Math.log(0.1), 10);
    expect(Number.isFinite(logLoss([f(1, 0)]))).toBe(true);
  });

  it("Brier is the mean squared error", () => {
    expect(brier([f(0.9, 1), f(0.9, 0)])).toBeCloseTo((0.01 + 0.81) / 2, 10);
  });

  it("AUC is 1 for perfect ranking, 0 for reversed, ½ for ties", () => {
    expect(auc([f(0.2, 0), f(0.8, 1)])).toBe(1);
    expect(auc([f(0.8, 0), f(0.2, 1)])).toBe(0);
    expect(auc([f(0.5, 0), f(0.5, 1)])).toBe(0.5);
    expect(auc([f(0.1, 0), f(0.4, 1), f(0.35, 0), f(0.8, 1)])).toBe(1);
    expect(auc([f(0.3, 1)])).toBeNaN();
  });

  it("bins predictions, and RMSE(bins) is 0 when every bin's rate matches its prediction", () => {
    const calibrated = [f(0.25, 1), f(0.25, 0), f(0.25, 0), f(0.25, 0), f(0.75, 1), f(0.75, 1)];
    calibrated.push(f(0.75, 1), f(0.75, 0));
    expect(rmseBins(calibrated)).toBeCloseTo(0, 10);
    expect(reliabilityBins(calibrated, 2)).toEqual([
      { from: 0, to: 0.5, count: 4, predicted: 0.25, observed: 0.25 },
      { from: 0.5, to: 1, count: 4, predicted: 0.75, observed: 0.75 },
    ]);
    expect(rmseBins([f(0.9, 0), f(0.9, 0)])).toBeCloseTo(0.9, 10);
  });
});

const day = (n: number) => new Date(Date.UTC(2026, 9, 1 + n, 10));
const answer = (itemId: string, n: number, correct: boolean): LoggedAnswer => ({
  id: `${itemId}-${n}`,
  itemId,
  reviewedAt: day(n),
  grade: correct ? 3 : 1,
  correct,
  guess: 0.25,
  oracle: correct ? 0.8 : 0.4,
});

describe("predictions and the comparison", () => {
  const student: StudentLog = {
    userId: "s1",
    family: "expHalfLife",
    answers: [
      answer("a", 0, true),
      answer("b", 0, true),
      answer("a", 1, true),
      answer("a", 7, false),
    ],
  };
  const models = [{ key: "sm2", label: "SM-2", scheduler: sm2V1 }];

  it("skips each item's first exposure and adds the guess floor to R", () => {
    const rows = predictions(models, [student]);
    expect(rows).toHaveLength(2);
    // After one Good, SM-2's interval is 1 day: R = 0.9 one day later, so P = 0.25 + 0.75 · 0.9.
    expect(rows[0]!.p.sm2).toBeCloseTo(0.25 + 0.75 * 0.9, 10);
    expect(rows[0]!.p.oracle).toBe(0.8);
    expect(rows[1]!.y).toBe(0);
  });

  it("is deterministic for a seed, and splits by family", () => {
    const run = () =>
      compareSchedulers(models, [student, { ...student, userId: "s2" }], {
        bootstrap: 50,
        seed: "t",
        now: day(10),
      });
    const report = run();
    expect(report).toEqual(run());
    expect(report.byFamily.map((group) => group.name)).toEqual(["expHalfLife"]);
    expect(report.overall.models.map((m) => m.key)).toEqual(["sm2", "oracle", "constant"]);
    expect(report.overall.answers).toBe(4);
  });
});
