import { z } from "zod";
import snapshot from "../content/evaluation/fsrs-vs-sm2.json";

/**
 * The FSRS-6 vs SM-2 comparison shown on /evaluation: a saved run of `npm run eval:snapshot`
 * (eval/compare, 09-evaluation.md E1), not a live computation. The page reads only this file, so
 * every visitor sees the same numbers, and the file says which cohort and seed produced them.
 */

const intervalSchema = z.object({ value: z.number(), low: z.number(), high: z.number() });

const binSchema = z.object({
  from: z.number(),
  to: z.number(),
  count: z.number().int().nonnegative(),
  predicted: z.number(),
  observed: z.number(),
});

const modelScoreSchema = z.object({
  key: z.string(),
  label: z.string(),
  logLoss: intervalSchema,
  auc: intervalSchema,
  rmseBins: intervalSchema,
  brier: z.number(),
  reliability: z.array(binSchema),
});

const groupSchema = z.object({
  name: z.string(),
  students: z.number().int().positive(),
  answers: z.number().int().positive(),
  correctRate: z.number(),
  models: z.array(modelScoreSchema).min(2),
  difference: z.object({ a: z.string(), b: z.string(), logLoss: intervalSchema }),
});

export const evaluationReportSchema = z.object({
  generatedAt: z.iso.datetime(),
  bootstrap: z.number().int().positive(),
  seed: z.string(),
  schedulers: z.record(z.string(), z.string()),
  cohort: z
    .object({
      version: z.string(),
      seed: z.string(),
      students: z.number().int().positive(),
      days: z.number().int().positive(),
      firstDate: z.string(),
      endDate: z.string(),
      configHash: z.string(),
    })
    .nullable(),
  overall: groupSchema,
  byFamily: z.array(groupSchema),
});

export type EvaluationReport = z.infer<typeof evaluationReportSchema>;
export type EvaluationGroup = z.infer<typeof groupSchema>;
export type ModelScore = z.infer<typeof modelScoreSchema>;
export type ReliabilityBin = z.infer<typeof binSchema>;

export const FSRS_KEY = "fsrs6";
export const SM2_KEY = "sm2";
export const ORACLE_KEY = "oracle";
export const CONSTANT_KEY = "constant";

/** The saved report. Parsed once; a malformed file fails the build, not a visitor's page. */
export const evaluationReport: EvaluationReport = evaluationReportSchema.parse(snapshot);

/** Readable names for the simulator's hidden forgetting families (eval/synth/config.ts). */
export const FAMILY: Record<string, { title: string; short: string; detail: string }> = {
  fsrsPerturbed: {
    title: "Students who forget the way FSRS assumes",
    short: "forget the way FSRS assumes",
    detail: "Memory follows the FSRS-6 equations, with each student’s own parameters.",
  },
  expHalfLife: {
    title: "Students who forget on a half-life curve",
    short: "forget on a half-life curve",
    detail: "Memory halves every h days (R = 2^(−t/h)): a curve FSRS does not assume.",
  },
};

export function groupTitle(group: EvaluationGroup): string {
  return FAMILY[group.name]?.title ?? group.name;
}

export function model(group: EvaluationGroup, key: string): ModelScore | undefined {
  return group.models.find((m) => m.key === key);
}

/** What one group's numbers say, worked out from them so the page's words can't drift. */
export interface Verdict {
  /** FSRS-6 − SM-2 log loss: "better" when the whole 95% interval is below 0. */
  fsrsVsSm2: "better" | "worse" | "unclear";
  /** FSRS-6 against always forecasting the group's average (point estimates only). */
  fsrsVsConstant: "better" | "worse";
  /** Share of the constant → oracle gap FSRS-6 closes; null without an oracle. */
  gapClosed: number | null;
}

export function verdict(group: EvaluationGroup): Verdict {
  const { low, high } = group.difference.logLoss;
  const fsrs = model(group, FSRS_KEY);
  const constant = model(group, CONSTANT_KEY);
  const oracle = model(group, ORACLE_KEY);
  if (!fsrs || !constant) throw new Error(`Group ${group.name} lacks FSRS-6 or the constant`);
  const span = oracle ? constant.logLoss.value - oracle.logLoss.value : 0;
  return {
    fsrsVsSm2: high < 0 ? "better" : low > 0 ? "worse" : "unclear",
    fsrsVsConstant: fsrs.logLoss.value < constant.logLoss.value ? "better" : "worse",
    gapClosed: oracle && span > 0 ? (constant.logLoss.value - fsrs.logLoss.value) / span : null,
  };
}
