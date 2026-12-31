/**
 * Metrics for probability forecasts of a yes/no outcome (09-evaluation.md §3): one prediction p
 * in (0, 1) per answer, and what happened, y ∈ {0, 1}. All pure.
 */

export interface Forecast {
  /** Predicted probability of a correct answer. */
  p: number;
  /** 1 if the answer was correct. */
  y: 0 | 1;
}

/** Predictions are kept away from 0 and 1 so one confident miss cannot make log loss infinite. */
export const EPSILON = 1e-6;

const clip = (p: number) => Math.min(1 - EPSILON, Math.max(EPSILON, p));

/** Mean of −[y ln p + (1 − y) ln(1 − p)]. Lower is better; a confident miss costs most. */
export function logLoss(forecasts: readonly Forecast[]): number {
  if (forecasts.length === 0) return Number.NaN;
  let sum = 0;
  for (const { p, y } of forecasts) {
    const q = clip(p);
    sum -= y === 1 ? Math.log(q) : Math.log(1 - q);
  }
  return sum / forecasts.length;
}

/** Mean of (p − y)²: the Brier score. Lower is better. */
export function brier(forecasts: readonly Forecast[]): number {
  if (forecasts.length === 0) return Number.NaN;
  let sum = 0;
  for (const { p, y } of forecasts) sum += (p - y) ** 2;
  return sum / forecasts.length;
}

/**
 * The chance that a random correct answer got a higher prediction than a random wrong one (ties
 * count half): the Mann–Whitney form of the area under the ROC curve. 0.5 is a coin; 1 is
 * perfect ranking. Says nothing about whether the probabilities themselves are right.
 */
export function auc(forecasts: readonly Forecast[]): number {
  const positives = forecasts.filter((f) => f.y === 1).length;
  const negatives = forecasts.length - positives;
  if (positives === 0 || negatives === 0) return Number.NaN;
  const sorted = [...forecasts].sort((a, b) => a.p - b.p);
  let rankSumPositives = 0;
  let i = 0;
  while (i < sorted.length) {
    let j = i;
    while (j + 1 < sorted.length && sorted[j + 1]!.p === sorted[i]!.p) j++;
    // Tied predictions share the average of their ranks (ranks start at 1).
    const averageRank = (i + j + 2) / 2;
    for (let k = i; k <= j; k++) if (sorted[k]!.y === 1) rankSumPositives += averageRank;
    i = j + 1;
  }
  return (rankSumPositives - (positives * (positives + 1)) / 2) / (positives * negatives);
}

export interface Bin {
  /** The bin's range of predictions, [from, to). */
  from: number;
  to: number;
  count: number;
  /** Mean prediction in the bin. */
  predicted: number;
  /** Share of correct answers in the bin. */
  observed: number;
}

/** Predictions grouped into equal-width bins: the points of a reliability (calibration) curve. */
export function reliabilityBins(forecasts: readonly Forecast[], bins = 10): Bin[] {
  const groups = Array.from({ length: bins }, () => ({ count: 0, p: 0, y: 0 }));
  for (const { p, y } of forecasts) {
    const index = Math.min(bins - 1, Math.max(0, Math.floor(p * bins)));
    const group = groups[index]!;
    group.count++;
    group.p += p;
    group.y += y;
  }
  return groups.flatMap((group, index) =>
    group.count === 0
      ? []
      : [
          {
            from: index / bins,
            to: (index + 1) / bins,
            count: group.count,
            predicted: group.p / group.count,
            observed: group.y / group.count,
          },
        ],
  );
}

/**
 * √(Σ n_b (p̄_b − ȳ_b)² / N) over 20 equal-width bins: how far predictions are from observed rates,
 * weighted by how many answers each bin holds. Lower is better. A calibration measure, which
 * is why log loss and AUC are always reported beside it (a constant can score well on it).
 */
export function rmseBins(forecasts: readonly Forecast[], bins = 20): number {
  if (forecasts.length === 0) return Number.NaN;
  let sum = 0;
  for (const bin of reliabilityBins(forecasts, bins)) {
    sum += bin.count * (bin.predicted - bin.observed) ** 2;
  }
  return Math.sqrt(sum / forecasts.length);
}

/** The value of `q` (0–1) in sorted `values`, by linear interpolation. */
export function quantile(sorted: readonly number[], q: number): number {
  if (sorted.length === 0) return Number.NaN;
  const position = (sorted.length - 1) * q;
  const below = Math.floor(position);
  const above = Math.ceil(position);
  const low = sorted[below]!;
  return low + (sorted[above]! - low) * (position - below);
}
