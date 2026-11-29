# 09 · Evaluation — replay harness, metrics, experiments, synthetic students

> **Folder:** `eval/` · **Owner:** Vaibhav (cost analysis: Anurag) · **Phase:** synthetic students in 3, harness started in 4 if time allows, full evaluation in 6
> **Why it exists:** this is where the project earns marks beyond "it works" (`mvp-spec-v0.2.md` §12). Everything in the engine was designed to make this chapter possible: a **pure scheduler**, an **append-only log**, and `context` / `scheduler_version` on every row.

---

## 1. Questions, metrics, data

| #      | Question (v0.2 §12)                                                          | Metric                                                                       | Data                                  | Section |
| ------ | ---------------------------------------------------------------------------- | ---------------------------------------------------------------------------- | ------------------------------------- | ------- |
| **E1** | Does FSRS predict recall better than SM-2 — and than trivial baselines?      | log loss · RMSE(bins) · AUC, per user and pooled                             | `review_log`, replayed                | §4.1    |
| **E2** | Does using confidence in the grade help, versus a confidence-blind baseline? | predictive log loss under each mapping; high-confidence error rate over time | `review_log`; optional randomised arm | §4.2    |
| **E3** | Do fitted parameters beat the defaults? _(stretch)_                          | log loss on held-out users                                                   | `review_log`                          | §4.3    |
| **E4** | Do flagged misconceptions actually get fixed?                                | recovery rate, time to recovery, re-error rate                               | `review_log`                          | §4.4    |
| **E5** | What does a student cost per day?                                            | USD per active student-day, by feature                                       | `llm_usage`                           | §4.5    |
| H      | Health of the engine (not hypotheses)                                        | _Easy_ share, lapse rate, adherence, backlog frequency, duel-vs-solo gap     | `review_log`, `review_sessions`       | §4.6    |

**Real data will be thin** — a few dozen students for a few weeks, with review intervals that barely reach weeks. Two mitigations from v0.2: **synthetic students** from known forgetting parameters (§5), and a **classmate cohort** starting at the end of Phase 3 (§6). The write-up states the limitation plainly instead of overclaiming.

---

## 2. The replay harness

### 2.1 Layout

```
eval/
  export/        pseudonymised snapshot: review_log + item type/topic, no free text     -> JSONL
  replay/        fold + predict, scheduler chosen explicitly from the registry
  metrics/       logLoss, auc, rmseBins, reliability, bootstrap
  experiments/   e1-scheduler  e2-mapping  e3-params  e4-recovery  e5-cost
  synth/         students.ts  truth/{fsrsPerturbed,expHalfLife}.ts  run.ts
  report/        build.ts  ->  out/report.md  out/*.csv  out/*.json
```

`pnpm eval:report` runs the entire chain, from export to report, and is **deterministic** (fixed seeds for bootstrap and synthetic students; no wall-clock reads). Every number in the write-up must come from it (Phase 6 exit criterion).

### 2.2 Algorithm

For each user, for each item with history ordered by `(reviewed_at, id)`:

```
state ← scheduler.initial()
for each review r_j in order:
    if j > 1 and in_scoring_set(r_j):
        p_j ← scheduler.retrievability(state, r_j.reviewed_at)       // prediction BEFORE seeing the outcome
        y_j ← r_j.correct ? 1 : 0
        record (user, item, p_j, y_j, elapsed_days_j, reps_before_j, lapses_before_j)
    state ← scheduler.next(state, grade_variant(r_j), r_j.reviewed_at)
```

Three properties make this honest:

- The prediction is made from the state **before** the outcome is applied (no leakage).
- The scheduler is chosen **explicitly** (`registry.get('sm2-v1')`), never "whatever is current".
- It uses the **production** scheduler code, so the evaluation measures what was shipped.

### 2.3 Grade variants (derived from stored fields)

The grade the app used is stored. The speed information is recoverable: for _Sure + correct_, `grade = 4` means "was fast", `3` means "was not".

| Mapping id                    | Rule on stored `(grade, confidence, correct)`                  |
| ----------------------------- | -------------------------------------------------------------- |
| `spec-v1` (as shipped)        | `grade` unchanged                                              |
| `blind-v0` (confidence-blind) | `correct ? 3 : 1`                                              |
| `lenient-v1`                  | _Think so + correct_ → 3; otherwise unchanged                  |
| `no-easy`                     | _Sure + correct_ → 3 (tests whether _Easy_ inflates stability) |

Duel rows (no confidence) keep their stored grade in every variant.

### 2.4 Scoring set

A review is **scored** if all hold: `context = 'solo'` · it is not the first review of its pair · `elapsed_days ≥ 0.5`. Duel reviews, first exposures and same-day repeats are **used to advance state but not scored**: duels have no confidence and are made under time pressure ([05](05-review-pipeline.md) §9); first reviews have nothing to predict; same-day repeats are trivially `R ≈ 1`.

Users with fewer than 30 scored reviews are excluded from per-user statistics and reported as a count.

---

## 3. Metrics

Let the scored reviews be `(p_j, y_j)`, `j = 1..M`, with `p_j` clipped to `[10⁻⁴, 1 − 10⁻⁴]`.

```
Log loss      LL  = −(1/M) Σ [ y_j ln p_j + (1 − y_j) ln(1 − p_j) ]                     lower better

AUC           P( p_j > p_k | y_j = 1, y_k = 0 ) + ½ P( equal )                            higher better; ranking only, ignores calibration

RMSE(bins)    group scored reviews into bins b by
                 (interval_bin, reps_bin, lapses_bin)
                 interval_bin = floor( log2( 2 · elapsed_days ) )            (0.5–1 d → 0, 1–2 d → 1, 2–4 d → 2, …)
                 reps_bin     = min(reps_before, 8)   grouped {1, 2, 3, 4–5, 6–8, 9+}
                 lapses_bin   = min(lapses_before, 3)
              RMSE_bins = sqrt( Σ_b n_b · ( mean_b(p) − mean_b(y) )² / Σ_b n_b )          lower better; calibration of the predicted R

Reliability   10 equal-width bins on p: reliability diagram and
              ECE = Σ_b (n_b/M) · | mean_b(p) − mean_b(y) |
```

**Aggregation.** Report **both** (a) _per-user_ metric averaged with equal weight per user, and (b) _pooled_ over all reviews. Pooled numbers are dominated by heavy users; per-user numbers are noisier. If they disagree, say so.

**Uncertainty.** Reviews of the same user are not independent, so resample **users**: 1 000 bootstrap resamples, percentile 95 % interval. For comparisons, bootstrap the **paired per-user difference** `Δ_u = metric_SM2(u) − metric_FSRS(u)`, and also report how many users favour each scheduler.

**SM-2 as a probability.** SM-2 outputs an interval, so its prediction is the proxy `p = 0.9^(t / interval)` ([04](04-scheduler.md) §7.2). This is an assumption of our evaluation and is stated in the write-up.

**Baselines** (so "better than SM-2" is not the only bar):

| Id       | Prediction                                        |
| -------- | ------------------------------------------------- |
| B0       | constant = global mean recall                     |
| B1       | constant = that user's mean recall                |
| FSRS     | `fsrs6-v1` (default parameters)                   |
| SM-2     | `sm2-v1` with the proxy                           |
| FSRS-fit | parameters fitted on training users (E3, stretch) |

---

## 4. Experiments

### 4.1 E1 — Scheduler comparison

Replay the same scored set under B0, B1, FSRS, SM-2. Report a table (per-user mean ± bootstrap CI; pooled) of LL, RMSE(bins), AUC, plus the paired `Δ` with CI and the user win counts. Include a figure: reliability diagram for FSRS and SM-2.

**Expect, and say, the following honestly.** With a few weeks of data most scored reviews have short intervals where schedulers differ little; FSRS's advantage in the literature appears over long histories and mature cards. A null result at this scale is a legitimate finding; the synthetic-student runs (§5) show what a difference _would_ look like when the truth is known.

### 4.2 E2 — Does confidence help?

Two parts, differing in strength:

1. **Predictive (always possible):** replay under `spec-v1`, `blind-v0`, `lenient-v1`, `no-easy`; compare LL / RMSE(bins). Says whether the mapping yields a better _memory model_, not whether students learn better — a replay cannot change what students were shown.
2. **Behavioural (needs a randomised arm):** the question in v0.2 §12.2 — _does confidence-aware scheduling reduce high-confidence errors over time?_ — is causal. The only honest design is to randomise cohort users at signup between `spec-v1` and `blind-v0` (a per-user config flag `mapping`) and compare the **high-confidence error rate** `HCE = misconception events / Sure reviews` per student-week. With ~10–20 students the test is underpowered; report effect size and CI, and do not claim significance that isn't there. If the cohort is too small for a randomised arm, report part 1 only and say so.

### 4.3 E3 — Fitted vs default parameters _(stretch)_

Split **users** (not reviews) into train / test (k-fold). Fit the 21 parameters on training users with the Open Spaced Repetition optimiser (verify the Node/Python tooling when Phase 6 starts), then compare LL on held-out users. Splitting by review would leak a user's own forgetting pattern into the test set. A positive result motivates `fsrs6-v2` ([04](04-scheduler.md) §8, §10).

### 4.4 E4 — Misconception recovery

For every misconception event (solo _Sure + wrong_) at review `k` of an item:

```
recovered@2   ⟺  reviews k+1 and k+2 of that item (solo) are both correct ∧ Sure
censored      ⟺  fewer than two later solo reviews exist
re-error      ⟺  some later solo review of the item is again Sure + wrong
```

Report: share recovered among non-censored events (with CI), share censored (a cohort-age effect — large early on), median reviews and days to recovery among recovered, and re-error rate. **Reference group:** _known gaps_ (wrong with _Think so_ / _No idea_) tracked identically. This does not prove the override _causes_ recovery, but it shows whether flagged items behave differently from ordinary misses, and it flags a broken feature (e.g. recovery no better than chance).

### 4.5 E5 — Cost per active student per day

From `llm_usage` (Anurag's table): `Σ cost_usd / (active students × active days)`, split by `feature` (item generation, short-answer grading, ghost text, chat), with p50 / p90 per student. Included for completeness: v0.2 §12.4 calls it "existential".

### 4.6 Health metrics

Descriptive, no hypothesis; they guard against silent failure:

| Metric                                     | Why                                                                                 |
| ------------------------------------------ | ----------------------------------------------------------------------------------- |
| Share of _Easy_ among _Sure + correct_     | checks the generosity of the "fast" rule ([05](05-review-pipeline.md) §5.3)         |
| Lapse rate (share _Again_) by interval bin | should rise with interval; if ≈ constant at ~10 % the 0.9-retention targeting works |
| Adherence and median session length        | is the budget realistic                                                             |
| Fraction of sessions with `backlog = true` | is `N` too small                                                                    |
| Duel-vs-solo predictive gap                | do duel-induced lapses distort the model ([05](05-review-pipeline.md) §9)           |
| Misconception rate over time               | sanity check of detection                                                           |

---

## 5. Synthetic students

**Purpose.** (1) Exercise the **production** engine end-to-end with realistic-looking review histories before real ones exist — staging dashboards, load, demo data. (2) Validate the evaluation machinery against a ground truth.

**What it can and cannot show.** The generator knows the truth, so the harness can be _tested_ against it. It cannot show that FSRS beats SM-2 in the real world: if the truth is FSRS-shaped, FSRS wins by construction. The write-up treats synthetic runs as a test of the pipeline and a depiction of what a given effect size looks like, never as evidence for the hypotheses.

### 5.1 How it runs

The generator drives the **real code**, not a copy: for each simulated day it calls `buildSession`, then for each planned item draws an answer from the student's hidden model and calls `recordReview` with an **injected clock** that advances by the simulated latency. Output rows are indistinguishable from real ones, with `scheduler_version = fsrs6-v1`. `pnpm db:seed` loads a fixed set (seeded RNG) onto staging.

### 5.2 Student model

All randomness comes from a seeded PRNG: `seed = hash(student_id)`.

| Component                      | Model                                                                                                                                                                                                                                                                                     |
| ------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **True forgetting parameters** | `w_s = clip( w_default ⊙ exp(ε) )`, `ε ~ N(0, 0.15²)` per parameter (decay `w20`: σ = 0.10), clipped to the library's valid ranges. Mismatch between truth and our defaults is deliberate.                                                                                                |
| **Ability**                    | `a_s ~ LogNormal(0, 0.25)` scales the stability-growth term: `S' = S · (1 + a_s · growth)`                                                                                                                                                                                                |
| **Item difficulty**            | each (student, item) draws `δ ~ N(0, 1)` added to `D` at first exposure, clamped to [1, 10]                                                                                                                                                                                               |
| **True recall**                | `R_true = R(t; S_true, w_s)`; correctness `y ~ Bernoulli( R_true + (1 − R_true) · g )` with guess rate `g = 0.25` (MCQ), `0.02` (cloze, short)                                                                                                                                            |
| **True memory update**         | after each exposure the hidden state advances by the FSRS-6 equations under `w_s`, with an internal grade: failure → _Again_; success → _Easy_ if `R_true > 0.97`, else _Good_. This is independent of the app's confidence-based mapping, as real memory is.                             |
| **Confidence**                 | latent `u = logit(clip(R_true, .02, .98)) + β_s + η`, `η ~ N(0, 0.8²)`, `β_s ~ N(0.4, 0.5²)` (positive β = over-confident). _Sure_ if `u > 1.2`; _Think so_ if `u > −0.4`; else _No idea_.                                                                                                |
| **Misconceptions**             | at first exposure an item is misconceived with probability `π = 0.08`. While misconceived: `P(correct) = 0.05` and `u += 2.0` (so _Sure_ is likely). After any exposure the belief is corrected with probability `ρ = 0.7`, and the hidden memory restarts as a fresh item graded _Hard_. |
| **Latency**                    | `ln L ~ N( ln(m_type · speed_s · (1 + 0.8 (1 − R_true))), 0.35² )`, `m = {mcq: 8 s, cloze: 12 s, short: 40 s}`, `speed_s ~ LogNormal(0, 0.3)`                                                                                                                                             |
| **Adherence**                  | each day active with probability `q_s ~ Beta(6, 2)` (mean 0.75); on an active day completes the session with probability 0.9, else a uniformly random prefix                                                                                                                              |
| **Content**                    | bank of 150 items over 8 topics (70 % MCQ, 20 % cloze, 10 % short); 30 new items released every 7 days; some students set an exam                                                                                                                                                         |
| **Truth families**             | `fsrsPerturbed` (above), `expHalfLife` (exponential forgetting, per-item half-life grows ×1.8 per success), so conclusions can be checked against a truth that is **not** FSRS-shaped                                                                                                     |

### 5.3 Harness validity checks

These are tests of the evaluation pipeline, run in CI on a small synthetic cohort:

| #   | Check                                                                               | Expected                                                                      |
| --- | ----------------------------------------------------------------------------------- | ----------------------------------------------------------------------------- |
| V1  | Predict with the **oracle** `p = R_true`                                            | log loss at the entropy floor; `RMSE_bins ≈ 0` — if not, the harness is wrong |
| V2  | FSRS with the **true** `w_s` ≤ FSRS with defaults ≤ SM-2 proxy (on `fsrsPerturbed`) | ordering holds; on `expHalfLife` the gaps shrink or reverse — documented      |
| V3  | Fit parameters on synthetic data (E3 pipeline)                                      | recovered `w` approach `w_s`                                                  |
| V4  | Calibration panel on synthetic logs                                                 | measured bias `B` correlates with injected `β_s` (Spearman ≥ 0.8)             |
| V5  | Misconception detection                                                             | events on first exposures ≈ `π × P(Sure given misconceived)`                  |
| V6  | Replay equivalence (invariant I2) holds on generated logs                           | `rebuildCardState` matches `card_state` exactly                               |
| V7  | Determinism                                                                         | two runs with the same seed produce byte-identical exports                    |

---

## 6. The classmate cohort

| Item      | Plan                                                                                                                                                         |
| --------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Who       | 10–20 classmates, **18+** (`build-plan.md` §11.3), recruited in Phase 3                                                                                      |
| When      | from the end of Phase 3, for at least 4–6 weeks before Phase 6; spaced-repetition data needs calendar time                                                   |
| Consent   | explicit, written, specific to evaluation use (what is logged, who sees it, how to withdraw and have data erased); DPDP rules apply (`mvp-spec-v0.2.md` §13) |
| Collected | `review_log` (including free-text `response`, which is not exported), `review_sessions`, `llm_usage`                                                         |
| Exported  | pseudonymous ids (salted hash), no free text, no emails                                                                                                      |
| Support   | a short onboarding, a weekly 15-minute check-in channel; no pressure to use the app — adherence is itself a result                                           |
| Arms      | optional randomised `mapping` flag for E2 part 2 if ≥ 20 students enrol                                                                                      |
| Freeze    | scheduler version and ranker version are not changed mid-study; if they must be, the change date is recorded and analyses split there                        |

---

## 7. Reporting

`out/` after `pnpm eval:report`:

| File                    | Contents                                                                             |
| ----------------------- | ------------------------------------------------------------------------------------ |
| `report.md`             | all tables below, with data snapshot id, seeds, git SHA, scheduler / ranker versions |
| `e1_scheduler.csv`      | per-user and pooled LL / RMSE / AUC with CIs; paired Δ; win counts                   |
| `e2_mapping.csv`        | per mapping; HCE series if a randomised arm exists                                   |
| `e3_params.csv`         | held-out LL (stretch)                                                                |
| `e4_recovery.csv`       | event counts, recovered, censored, re-error, time to recovery, reference group       |
| `e5_cost.csv`           | cost by feature, p50 / p90                                                           |
| `health.csv`            | the §4.6 metrics                                                                     |
| `figures/`              | reliability diagrams, calibration curves over time, recovery curves                  |
| `synthetic_validity.md` | V1–V7 results                                                                        |

The write-up's evaluation section is assembled from these files and from nothing else.

---

## 8. Threats to validity (to state in the report)

| Threat                                                                                           | Mitigation / how it is stated                                                                   |
| ------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------- |
| **Thin data** — short histories, short intervals                                                 | report CIs and counts; call null results null; use synthetic data to show effect sizes          |
| **Cohort bias** — classmates, 18+, motivated, novelty                                            | say so; do not generalise to school students                                                    |
| **Truth is our label** — "recalled" means _correct_ on items our own system generated and graded | acknowledge; MCQ guess floors inflate recall at low `R`; the calibration view helps expose this |
| **Generator favours FSRS**                                                                       | `expHalfLife` truth family; synthetic results are pipeline tests only                           |
| **Non-independent reviews**                                                                      | user-level bootstrap; per-user averages next to pooled ones                                     |
| **Mid-study changes**                                                                            | versions frozen; any change dated and analyses split                                            |
| **Multiple comparisons**                                                                         | a small fixed set of pre-declared experiments (E1–E5); no fishing                               |
| **Parameter-fit leakage**                                                                        | split by user, never by review                                                                  |
| **Replay cannot test policy effects**                                                            | E2 part 1 measures prediction; only the randomised arm can speak to learning                    |
