# 08 · Analytics — the five dashboard panels

> **Package:** `packages/revision/analytics/` · **API:** `/api/analytics/*` · **Owner of the logic and endpoints:** Vaibhav. **Owner of the panel UI:** Anurag, except the calibration-curve panel, which is Vaibhav's (`task-distribution.md` §3).
> **Phase:** 4. Every panel is a **pure aggregation over `review_log` and `card_state`** — there is no analytics pipeline, no event stream and no separate store (`mvp-spec-v0.2.md` §3).

| v0.2 panel                                      | Section here                 | Endpoint                            |
| ----------------------------------------------- | ---------------------------- | ----------------------------------- |
| 1 Topic mastery heatmap                         | §2                           | `GET /api/analytics/mastery`        |
| 2 Calibration curve — _lead the demo with this_ | §3                           | `GET /api/analytics/calibration`    |
| 3 Misconception list                            | §4                           | `GET /api/analytics/misconceptions` |
| 4 Retention forecast                            | §5 (→ [07](07-exam-mode.md)) | `GET /api/exams/:id/forecast`       |
| 5 Workload forecast                             | §6                           | `GET /api/analytics/workload`       |

All endpoints are per-student, authenticated, and read only the caller's own data. Nothing here is a cohort view; those exist only for the evaluation ([§7](#7-cohort-metrics-for-the-evaluation-not-a-product-feature)).

**Delivery order (to keep Anurag unblocked):** the Zod shapes and fixtures for every endpoint ship **first** ([§8](#8-delivery-to-anurag)), then the real implementation.

---

## 1. Conventions

- "Now" is the server clock; "today" is the student's local day.
- Every `R` is computed by the item's own scheduler: `registry.get(card_state.scheduler_version).retrievability(state, at)` ([04](04-scheduler.md) §5.3).
- Retired items and items outside the user's bank ([03](03-data-model.md) §7.1) are excluded everywhere.
- Duel reviews are excluded from everything that depends on confidence or latency (calibration, mastery history) and included in state-derived quantities (a duel answer changed `card_state`).
- Topics without tags (`topic_id = null`) are grouped as `Untagged · <source title>`.

---

## 2. Panel 1 — Topic mastery

For topic `T` with bank items `A_T` and seen items `S_T ⊆ A_T`:

```
mastery_seen(T) = mean_{i ∈ S_T}  R(i, now)                    0 if S_T is empty
coverage(T)     = |S_T| / |A_T|
knowledge(T)    = Σ_{i ∈ S_T} R(i, now)  /  |A_T|              = mastery_seen · coverage ; unseen count as 0
```

| Field                         | Use in the UI                                                                  |
| ----------------------------- | ------------------------------------------------------------------------------ |
| `mastery_seen`                | **cell colour** — "of what you've studied, how much do you currently remember" |
| `n_items` (the size of `A_T`) | cell size — the "weighted by item count" in v0.2                               |
| `coverage`                    | badge when < 50 % — "40 % of this topic not studied yet"                       |
| `knowledge`                   | tooltip — "if I were tested on everything in this topic right now"             |
| `band`                        | `strong ≥ 0.90 · ok 0.75–0.90 · weak 0.60–0.75 · at_risk < 0.60`               |

```ts
type MasteryResponse = {
  as_of: string;
  topics: {
    topic_id: string | null;
    name: string;
    n_items: number;
    n_seen: number;
    mastery_seen: number;
    coverage: number;
    knowledge: number;
    band: "strong" | "ok" | "weak" | "at_risk";
    next_due_in_days: number | null;
  }[];
  overall: { mastery_seen: number; coverage: number; knowledge: number };
};
```

Computation: one pass over the user's `card_state` rows (the same load as the queue, [06](06-queue-ranker.md) §2), grouped by topic key. `R` is evaluated at `now`, not stored.

---

## 3. Panel 2 — Calibration curve ("the one nobody else has")

**Question:** when you say _Sure_, are you actually right that often?

### 3.1 Data

Solo reviews in a window (default 90 days), grouped by the confidence the student gave. Three buckets:

| Bucket   | Nominal probability `p_k` |
| -------- | ------------------------- |
| Sure     | **0.90**                  |
| Think so | **0.60**                  |
| No idea  | **0.25**                  |

The nominal values are conventions, shown to the student in plain words ("when you press _Sure_, you should be right about 9 times in 10"). `0.25` is the chance rate of a four-option MCQ; cloze and short answer have chance ≈ 0, so the curve can be filtered by item type (`?type=mcq|cloze|short|all`). They are constants in `RevisionConfig` ([11](11-decisions.md) D-18).

### 3.2 Formulas

For bucket `k`: `n_k` reviews, `c_k` correct, `acc_k = c_k / n_k`. Total `N = Σ n_k`, overall accuracy `ō = Σ c_k / N`.

```
Wilson 95 % interval for acc_k   (z = 1.96)
  centre = ( acc_k + z²/(2 n_k) ) / ( 1 + z²/n_k )
  half   = z · sqrt( acc_k (1 − acc_k)/n_k + z²/(4 n_k²) ) / ( 1 + z²/n_k )

Brier score       BS  = (1/N) · Σ_i ( p_{k(i)} − y_i )²          y_i = 1 if correct else 0 ; lower is better
Decomposition     BS  = REL − RES + UNC          (exact, because the forecast is constant inside a bucket)
  REL (reliability)  = Σ_k (n_k/N) · (p_k − acc_k)²              miscalibration; 0 is perfect
  RES (resolution)   = Σ_k (n_k/N) · (acc_k − ō)²                how well confidence separates right from wrong; higher is better
  UNC (uncertainty)  = ō (1 − ō)                                 difficulty of the material, not the student
Bias              B   = Σ_k (n_k/N) · (p_k − acc_k)              > 0 over-confident ; < 0 under-confident
```

**Verdict** (overall):

| Condition                                          | Verdict             |
| -------------------------------------------------- | ------------------- |
| `N < 30` or fewer than two buckets with `n_k ≥ 10` | `insufficient_data` |
| `B > +0.05`                                        | `overconfident`     |
| `B < −0.05`                                        | `underconfident`    |
| otherwise                                          | `well_calibrated`   |

Buckets with `n_k < 10` are returned but flagged `low_n` so the UI greys them. The ±0.05 threshold is a constant to revisit with cohort data.

### 3.3 Worked example

100 solo reviews:

| Bucket   | n   | correct | acc  | p    | gap `p − acc` | Wilson 95 % |
| -------- | --- | ------- | ---- | ---- | ------------- | ----------- |
| Sure     | 40  | 32      | 0.80 | 0.90 | **+0.10**     | 0.65 – 0.90 |
| Think so | 30  | 18      | 0.60 | 0.60 | 0.00          | 0.42 – 0.75 |
| No idea  | 30  | 9       | 0.30 | 0.25 | −0.05         | 0.17 – 0.48 |

- `ō = 59/100 = 0.59`; `UNC = 0.59 × 0.41 = 0.2419`
- `BS = (32·0.01 + 8·0.81 + 18·0.16 + 12·0.36 + 9·0.5625 + 21·0.0625)/100 = 20.375/100 = 0.2038`
- `REL = 0.4·0.01 + 0.3·0 + 0.3·0.0025 = 0.0048`
- `RES = 0.4·(0.21)² + 0.3·(0.01)² + 0.3·(0.29)² = 0.0429`
- Check: `REL − RES + UNC = 0.0048 − 0.0429 + 0.2419 = 0.2038` ✓
- `B = 0.4·0.10 + 0.3·0 + 0.3·(−0.05) = +0.025` → **well_calibrated** overall, yet the _Sure_ bucket alone is 10 points over-confident — which is the message worth showing: _"When you're certain, you're right 8 times in 10, not 9."_

The same example is the golden test for the implementation ([§9](#9-tests)).

### 3.4 Over time

```ts
series: {
  week_start: string;
  n: number;
  brier: number;
  bias: number;
  sure_accuracy: number | null;
}
[];
```

Weekly buckets (ISO week, local time). This is the curve that answers v0.2 §12.2: _does confidence-aware scheduling reduce high-confidence errors over time?_ (The same function runs on cohort data in [09](09-evaluation.md).)

### 3.5 Response

```ts
type CalibrationResponse = {
  window_days: number;
  item_type: "all" | "mcq" | "cloze" | "short";
  n: number;
  buckets: {
    confidence: Confidence;
    nominal: number;
    n: number;
    correct: number;
    accuracy: number;
    gap: number;
    ci: [number, number];
    low_n: boolean;
  }[];
  brier: number;
  reliability: number;
  resolution: number;
  uncertainty: number;
  bias: number;
  verdict: "insufficient_data" | "well_calibrated" | "overconfident" | "underconfident";
  headline: string; // server-composed, e.g. "When you're sure, you're right 80 % of the time (nominal 90 %)."
  series: {
    week_start: string;
    n: number;
    brier: number;
    bias: number;
    sure_accuracy: number | null;
  }[];
};
```

---

## 4. Panel 3 — Misconceptions

### 4.1 Definition and status

A **misconception event** is a solo review that is _Sure + wrong_ ([05](05-review-pipeline.md) §6.1). For each item with at least one event in the window:

| Status         | Rule                                                                                                              |
| -------------- | ----------------------------------------------------------------------------------------------------------------- |
| **open**       | the item's **latest** review is a misconception event (`misconception_until IS NOT NULL`)                         |
| **recovering** | latest review is _not_ an event, but fewer than two consecutive reviews since the last event are _correct + Sure_ |
| **resolved**   | the two reviews after the last event are both _correct + Sure_ ([05](05-review-pipeline.md) §6.5)                 |

### 4.2 Response

```ts
type MisconceptionItem = {
  item_id: string;
  prompt: string;
  topic: { id: string | null; name: string };
  status: "open" | "recovering" | "resolved";
  times_flagged: number;
  first_flagged_at: string;
  last_flagged_at: string;
  your_wrong_answer: string | null; // from review_log.response (C-1) at the last event
  correct_answer: string;
  citation: Citation; // clickable to the note block / PDF page
  next_due_at: string | null;
  recovery: { reviews_since: number; correct_sure_streak: number };
  explain: { item_id: string; review_id: string }; // handed to Anurag's explanation flow
};
```

Sorted: open first, then by `last_flagged_at` descending. Default view = open + recovering; "resolved" is a filter and a motivational counter ("11 misconceptions fixed").

### 4.3 Query shape

```sql
WITH ordered AS (
  SELECT rl.*, (rl.confidence = 'sure' AND NOT rl.correct) AS is_event,
         row_number() OVER (PARTITION BY rl.item_id ORDER BY rl.reviewed_at, rl.id) AS seq
  FROM review_log rl
  WHERE rl.user_id = $1 AND rl.context = 'solo' AND rl.reviewed_at >= $2
)
SELECT item_id, count(*) FILTER (WHERE is_event) AS times_flagged,
       min(reviewed_at) FILTER (WHERE is_event) AS first_flagged_at,
       max(reviewed_at) FILTER (WHERE is_event) AS last_flagged_at
FROM ordered GROUP BY item_id HAVING bool_or(is_event);
```

Status and recovery counters are computed in TypeScript from each item's ordered history (short lists, clearer than SQL). The item prompt, correct answer and citation come from `items`/`chunks`.

**The hand-off to the teaching bot:** each entry carries `explain` — the item and review ids Anurag's flow needs to render _"You were confident that X. Here's what your notes actually say."_ (`mvp-spec-v0.2.md` §9). Vaibhav does not build the explanation UI.

---

## 5. Panel 4 — Retention forecast

Fully specified in [07](07-exam-mode.md): `GET /api/exams/:id/forecast` returns `ExamForecast` (§6) with the sentence templates (§7). The panel is composed of

1. a headline sentence chosen by `status`,
2. a histogram of `R_exam` — "if you do nothing more" vs "with the recommended plan",
3. the daily plan as a bar series with the student's current slot count as a line,
4. the assumptions as a footnote.

With no active exam the panel shows a call to action ("Set an exam date") rather than an empty chart.

---

## 6. Panel 5 — Workload forecast (next 14 days)

**Question:** how many items will be due each day if I keep going?

For each seen, non-retired item:

```
scheduled[d] = number of items whose due_at falls on local day d            (d = 0 also includes everything already overdue)
projected[d] = number of reviews on day d if every item is reviewed on its due day with grade Good, no capacity limit
               (chains: an item reviewed on day 3 contributes again at its new due_at if that is ≤ day 13)
```

`projected` is a short simulation with the same `scheduler.next` ([07](07-exam-mode.md) §5 uses the same machinery): O(items × reviews-in-horizon), trivially cheap.

```ts
type WorkloadResponse = {
  days: { date: string; scheduled: number; projected: number; overdue?: number }[]; // 14 entries
  slots_per_day: number; // N from the student's budget
  new_items_available: number; // unseen items in the bank
  backlog: boolean; // overdue + misconception ≥ N today
  assumptions: string[];
};
```

Presentation guidance: stacked bars for `scheduled` (solid) and `projected − scheduled` (hatched), a horizontal line at `slots_per_day`. Days above the line mean deferral; the sentence "You'll be over budget on Thursday — a little extra time on Tuesday helps" is a nice touch but not required.

---

## 7. Cohort metrics for the evaluation (not a product feature)

These are computed offline by `eval/` ([09](09-evaluation.md)) over the **consented** cohort with pseudonymous ids, and are never shown in the app or returned by any endpoint:

| Metric                              | Definition                                                                                                        |
| ----------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| Adherence                           | active days / days since first review                                                                             |
| Reviews per student per day         | mean and distribution                                                                                             |
| Lapse rate                          | share of solo reviews graded _Again_                                                                              |
| Easy share                          | share of _Easy_ among _Sure + correct_ (checks the generosity of the fast rule, [05](05-review-pipeline.md) §5.3) |
| Misconception rate                  | misconception events / solo reviews                                                                               |
| Calibration Brier distribution      | per-student `BS` and `B`                                                                                          |
| LLM cost per active student per day | from `llm_usage` (Anurag's tables)                                                                                |

`mvp-spec-v0.2.md` §13 forbids behavioural analytics beyond what the student sees. The cohort therefore **opts in explicitly** to evaluation use in writing, is 18+, and sees what is collected; exports contain no free text and no direct identifiers ([03](03-data-model.md) §8).

---

## 8. Delivery to Anurag

Phase 4 starts with a PR containing, for every endpoint above, a Zod schema and fixtures in `packages/contracts`:

| Fixture                                                                             | Scenario                                          |
| ----------------------------------------------------------------------------------- | ------------------------------------------------- |
| `analytics.mastery.json`                                                            | five topics across all four bands, one untagged   |
| `analytics.calibration.well.json` · `.overconfident.json` · `.insufficient.json`    | the three verdicts; the first is the §3.3 example |
| `analytics.misconceptions.json`                                                     | one open, one recovering, one resolved            |
| `analytics.workload.json`                                                           | backlog day plus a quiet day                      |
| `exam.forecast.on_track.json` · `.tight.json` · `.behind.json` · `.infeasible.json` | the four statuses                                 |

CI validates each fixture against its schema, so stubs cannot drift from the real contract. Anurag builds the panels against fixtures; the real endpoints replace them without UI changes. After Phase 3, `pnpm db:seed` loads **synthetic students** ([09](09-evaluation.md) §5) so the real endpoints return real-looking data on staging before the cohort has accumulated history.

---

## 9. Tests

| Kind                     | What                                                                                                                                                                     |
| ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **Golden — calibration** | the §3.3 table reproduces `BS = 0.20375`, `REL = 0.00475`, `RES = 0.0429`, `UNC = 0.2419`, `B = 0.025`, verdict `well_calibrated`; decomposition identity holds to 1e-12 |
| Property — calibration   | `BS = REL − RES + UNC` for random data; perfect calibration ⇒ `REL = 0`; all-correct data ⇒ `UNC = 0`; Wilson interval ⊂ [0,1] and contains `acc`                        |
| Mastery                  | single topic, empty topic, untagged grouping, retired items excluded, coverage arithmetic, band thresholds at exact boundaries                                           |
| Misconceptions           | status transitions on constructed histories: event→open; event→correct+think-so→recovering; event→2×correct+sure→resolved; event→event→times_flagged = 2                 |
| Workload                 | chain projection matches stepping the scheduler by hand for two items; overdue lands on day 0                                                                            |
| Exclusions               | duel rows never appear in calibration, never in latency-based numbers                                                                                                    |
| Privacy                  | endpoints reject cross-user access; no response includes another user's ids; `response` text is returned only to its owner                                               |
| Performance              | 10 000 `card_state` + 100 000 `review_log` rows: each endpoint < 300 ms                                                                                                  |

**Caching:** responses are cached per user for 60 seconds in process memory; a miss recomputes from the database. No invalidation logic is needed at this scale.
