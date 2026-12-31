import { fsrs6V1, sm2V1 } from "@repo/scheduler";
import type { Model } from "./compare";

export {
  type CompareReport,
  compareSchedulers,
  CONSTANT_KEY,
  type GroupReport,
  type Interval,
  type LoggedAnswer,
  type Model,
  type ModelScore,
  ORACLE_KEY,
  predictions,
  type StudentLog,
} from "./compare";
export { type Cohort, loadSyntheticLogs, readTruth, type Truth } from "./load";
export { auc, type Bin, brier, type Forecast, logLoss, reliabilityBins, rmseBins } from "./metrics";

/** The comparison of 09-evaluation.md E1: the engine's scheduler first, the baseline second. */
export const SCHEDULERS: readonly Model[] = [
  { key: "fsrs6", label: "FSRS-6", scheduler: fsrs6V1 },
  { key: "sm2", label: "SM-2 (1987)", scheduler: sm2V1 },
];
