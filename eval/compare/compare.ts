import type { Grade, Scheduler } from "@repo/scheduler";
import { Rng } from "../synth/rng";
import type { Cohort } from "./load";
import {
  auc,
  type Bin,
  brier,
  type Forecast,
  logLoss,
  quantile,
  reliabilityBins,
  rmseBins,
} from "./metrics";

/** One logged answer, as the comparison needs it. */
export interface LoggedAnswer {
  id: string;
  itemId: string;
  reviewedAt: Date;
  /** The grade recorded at the time, which is what each scheduler is replayed with. */
  grade: Grade;
  correct: boolean;
  /**
   * The chance of a correct answer with nothing remembered: 1/k for an MCQ with k options, else 0.
   * A model's recall R becomes P(correct) = g + (1 − g)·R, the same way for every model.
   */
  guess: number;
  /** The hidden true P(correct), for simulated students only (the truth sidecar). */
  oracle?: number;
}

export interface StudentLog {
  userId: string;
  /** The simulated student's hidden forgetting model, when known. */
  family?: string;
  /** In the order they happened: (reviewed_at, id). */
  answers: LoggedAnswer[];
}

export interface Model {
  key: string;
  label: string;
  scheduler: Scheduler;
}

/** One answer that every model is scored on: not an item's first exposure. */
interface Row {
  student: number;
  y: 0 | 1;
  p: Record<string, number>;
}

export interface Interval {
  value: number;
  /** 95% bootstrap interval, resampling students. */
  low: number;
  high: number;
}

export interface ModelScore {
  key: string;
  label: string;
  logLoss: Interval;
  auc: Interval;
  rmseBins: Interval;
  brier: number;
  reliability: Bin[];
}

export interface GroupReport {
  name: string;
  students: number;
  /** Answers scored: every answer except each item's first. */
  answers: number;
  correctRate: number;
  models: ModelScore[];
  /** Log loss of the first scheduler minus the second: below 0 means the first predicts better. */
  difference: { a: string; b: string; logLoss: Interval };
}

export interface CompareReport {
  generatedAt: string;
  bootstrap: number;
  seed: string;
  schedulers: Record<string, string>;
  /** The synthetic cohort scored, from the truth sidecar; null without one. */
  cohort: Cohort | null;
  overall: GroupReport;
  byFamily: GroupReport[];
}

export const ORACLE_KEY = "oracle";
export const CONSTANT_KEY = "constant";

/**
 * What each scheduler predicted before every answer after an item's first: the card state is
 * replayed from the log (the grades recorded at the time), R is read at the answer's moment, and
 * the guess floor is added. A first exposure is skipped: no model has seen the item yet.
 */
export function predictions(models: readonly Model[], students: readonly StudentLog[]): Row[] {
  const rows: Row[] = [];
  students.forEach((student, index) => {
    const states = new Map<string, Map<string, ReturnType<Scheduler["initial"]>>>();
    for (const model of models) states.set(model.key, new Map());
    const seen = new Set<string>();
    for (const answer of student.answers) {
      const first = !seen.has(answer.itemId);
      seen.add(answer.itemId);
      const p: Record<string, number> = {};
      for (const model of models) {
        const cards = states.get(model.key)!;
        const state = cards.get(answer.itemId) ?? model.scheduler.initial();
        if (!first) {
          const recall = model.scheduler.retrievability(state, answer.reviewedAt);
          p[model.key] = answer.guess + (1 - answer.guess) * recall;
        }
        cards.set(answer.itemId, model.scheduler.next(state, answer.grade, answer.reviewedAt));
      }
      if (first) continue;
      if (answer.oracle !== undefined) p[ORACLE_KEY] = answer.oracle;
      rows.push({ student: index, y: answer.correct ? 1 : 0, p });
    }
  });
  return rows;
}

const forecastsOf = (rows: readonly Row[], key: string): Forecast[] =>
  rows.flatMap((row) => (row.p[key] === undefined ? [] : [{ p: row.p[key], y: row.y }]));

/** Every row of the drawn students; a student drawn twice counts twice. */
function resample(byStudent: readonly Row[][], rng: Rng): Row[] {
  const drawn: Row[] = [];
  for (let i = 0; i < byStudent.length; i++) {
    drawn.push(...byStudent[rng.int(0, byStudent.length - 1)]!);
  }
  return drawn;
}

function interval(value: number, draws: number[]): Interval {
  const sorted = draws.filter(Number.isFinite).sort((a, b) => a - b);
  return { value, low: quantile(sorted, 0.025), high: quantile(sorted, 0.975) };
}

/**
 * Scores the models on one group of rows, with 95% intervals from resampling whole students
 * (answers of one student are not independent, so resampling answers would be too narrow).
 */
export function scoreGroup(
  name: string,
  rows: readonly Row[],
  models: readonly { key: string; label: string }[],
  options: { bootstrap: number; seed: string },
): GroupReport {
  const studentIds = [...new Set(rows.map((row) => row.student))];
  const byStudent = studentIds.map((id) => rows.filter((row) => row.student === id));
  const rng = new Rng("compare", options.seed, name);
  const metrics = { logLoss, auc, rmseBins } as const;
  const draws = new Map<string, Record<keyof typeof metrics, number[]>>();
  for (const model of models) draws.set(model.key, { logLoss: [], auc: [], rmseBins: [] });
  const differenceDraws: number[] = [];
  const [a, b] = models;

  for (let i = 0; i < options.bootstrap; i++) {
    const sample = resample(byStudent, rng);
    for (const model of models) {
      const forecasts = forecastsOf(sample, model.key);
      const target = draws.get(model.key)!;
      for (const metric of Object.keys(metrics) as (keyof typeof metrics)[]) {
        target[metric].push(metrics[metric](forecasts));
      }
    }
    if (a && b) {
      differenceDraws.push(
        logLoss(forecastsOf(sample, a.key)) - logLoss(forecastsOf(sample, b.key)),
      );
    }
  }

  const scores = models.map((model): ModelScore => {
    const forecasts = forecastsOf(rows, model.key);
    const target = draws.get(model.key)!;
    return {
      key: model.key,
      label: model.label,
      logLoss: interval(logLoss(forecasts), target.logLoss),
      auc: interval(auc(forecasts), target.auc),
      rmseBins: interval(rmseBins(forecasts), target.rmseBins),
      brier: brier(forecasts),
      reliability: reliabilityBins(forecasts),
    };
  });

  return {
    name,
    students: studentIds.length,
    answers: rows.length,
    correctRate: rows.reduce((sum, row) => sum + row.y, 0) / Math.max(1, rows.length),
    models: scores,
    difference: {
      a: a?.key ?? "",
      b: b?.key ?? "",
      logLoss: interval(
        a && b ? logLoss(forecastsOf(rows, a.key)) - logLoss(forecastsOf(rows, b.key)) : NaN,
        differenceDraws,
      ),
    },
  };
}

/**
 * FSRS-6 against SM-2 (and an oracle, when the hidden truth is known) on the same answers: the
 * first two models are compared directly. A constant forecast, the group's own correct rate, is
 * added as the floor any model must beat.
 */
export function compareSchedulers(
  models: readonly Model[],
  students: readonly StudentLog[],
  options: { bootstrap?: number; seed?: string; now?: Date; cohort?: Cohort | null } = {},
): CompareReport {
  const bootstrap = options.bootstrap ?? 1000;
  const seed = options.seed ?? "compare-v1";
  const rows = predictions(models, students);
  const hasOracle = rows.length > 0 && rows.every((row) => row.p[ORACLE_KEY] !== undefined);

  const group = (name: string, groupRows: Row[]) => {
    const rate = groupRows.reduce((sum, row) => sum + row.y, 0) / Math.max(1, groupRows.length);
    const withConstant = groupRows.map((row) => ({
      ...row,
      p: { ...row.p, [CONSTANT_KEY]: rate },
    }));
    const scored = [
      ...models.map(({ key, label }) => ({ key, label })),
      ...(hasOracle ? [{ key: ORACLE_KEY, label: "Oracle (the hidden truth)" }] : []),
      { key: CONSTANT_KEY, label: "Constant (the average)" },
    ];
    return scoreGroup(name, withConstant, scored, { bootstrap, seed });
  };

  const families = [...new Set(students.flatMap((s) => (s.family ? [s.family] : [])))].sort();
  return {
    generatedAt: (options.now ?? new Date()).toISOString(),
    bootstrap,
    seed,
    schedulers: Object.fromEntries(models.map((m) => [m.key, m.scheduler.version])),
    cohort: options.cohort ?? null,
    overall: group("All students", rows),
    byFamily: families.map((family) => {
      const members = new Set(students.flatMap((s, index) => (s.family === family ? [index] : [])));
      return group(
        family,
        rows.filter((row) => members.has(row.student)),
      );
    }),
  };
}
