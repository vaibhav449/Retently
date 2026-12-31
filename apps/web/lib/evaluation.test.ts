import { describe, expect, it } from "vitest";
import {
  CONSTANT_KEY,
  type EvaluationGroup,
  evaluationReport,
  FAMILY,
  FSRS_KEY,
  ORACLE_KEY,
  SM2_KEY,
  verdict,
} from "./evaluation";

const score = (key: string, value: number, low = value, high = value) => ({
  key,
  label: key,
  logLoss: { value, low, high },
  auc: { value: 0.5, low: 0.5, high: 0.5 },
  rmseBins: { value: 0, low: 0, high: 0 },
  brier: 0,
  reliability: [],
});

function group(
  fsrs: number,
  constant: number,
  oracle: number | null,
  difference: [number, number],
): EvaluationGroup {
  return {
    name: "g",
    students: 2,
    answers: 10,
    correctRate: 0.8,
    models: [
      score(FSRS_KEY, fsrs),
      score(SM2_KEY, fsrs + 0.1),
      score(CONSTANT_KEY, constant),
      ...(oracle === null ? [] : [score(ORACLE_KEY, oracle)]),
    ],
    difference: {
      a: FSRS_KEY,
      b: SM2_KEY,
      logLoss: {
        value: (difference[0] + difference[1]) / 2,
        low: difference[0],
        high: difference[1],
      },
    },
  };
}

describe("the saved evaluation report", () => {
  it("parses, and covers every family the page names", () => {
    expect(evaluationReport.bootstrap).toBeGreaterThan(0);
    expect(evaluationReport.overall.models.map((m) => m.key)).toEqual(
      expect.arrayContaining([FSRS_KEY, SM2_KEY, CONSTANT_KEY]),
    );
    for (const family of evaluationReport.byFamily) {
      expect(FAMILY[family.name], family.name).toBeDefined();
    }
  });

  it("scores the same answers in the families as overall", () => {
    const { overall, byFamily } = evaluationReport;
    expect(byFamily.reduce((sum, g) => sum + g.answers, 0)).toBe(overall.answers);
    expect(byFamily.reduce((sum, g) => sum + g.students, 0)).toBe(overall.students);
  });
});

describe("verdict", () => {
  it("calls FSRS-6 better only when the whole interval is below zero", () => {
    expect(verdict(group(0.3, 0.4, 0.2, [-0.2, -0.05])).fsrsVsSm2).toBe("better");
    expect(verdict(group(0.3, 0.4, 0.2, [-0.2, 0.01])).fsrsVsSm2).toBe("unclear");
    expect(verdict(group(0.3, 0.4, 0.2, [0.01, 0.2])).fsrsVsSm2).toBe("worse");
  });

  it("compares FSRS-6 with the constant and measures the gap it closes", () => {
    const v = verdict(group(0.35, 0.4, 0.3, [-0.2, -0.1]));
    expect(v.fsrsVsConstant).toBe("better");
    expect(v.gapClosed).toBeCloseTo(0.5);
    expect(verdict(group(0.45, 0.4, 0.3, [-0.2, -0.1])).fsrsVsConstant).toBe("worse");
  });

  it("has no gap without an oracle", () => {
    expect(verdict(group(0.35, 0.4, null, [-0.2, -0.1])).gapClosed).toBeNull();
  });
});
