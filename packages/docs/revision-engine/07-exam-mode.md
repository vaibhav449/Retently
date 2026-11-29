# 07 · Exam mode — optimising recall on one date

> **Package:** `packages/revision/exam/` · **API:** `/api/exams`, `/api/exams/:id/forecast` · **Owner:** Vaibhav · **Phase:** 3 (queue integration + setup), 4 (dashboard panel 4)
> **Strongest demo point** in `mvp-spec-v0.2.md` §7.6: a normal scheduler can say "due in 6 days"; this one can say "your predicted recall on 12 November is 74 %, and you need 12 reviews a day to get it to 90 %".
> **Read §3 first** — it corrects two claims in `revision-engine-explained.md` §8 that this doc's design depends on.

---

## 1. What changes, and what honestly doesn't

Normal mode optimises _indefinite retention_: keep every item near `R = 0.9` forever. Exam mode re-targets the same memory model at **one date**: maximise the number of in-scope items whose predicted recall on that date is at least a target (default 0.9).

It needs no new model. `scheduler.retrievability(state, at)` already accepts any time; exam mode calls it with `at = exam date`.

What exam mode actually does in this design — stated precisely because the effect is subtler than the pitch suggests:

| Mechanism          | What it does                                                                                                           | Where |
| ------------------ | ---------------------------------------------------------------------------------------------------------------------- | ----- |
| **Forecast**       | Predicts exam-day recall per item and in aggregate; says how many reviews per day are needed                           | §5    |
| **Prioritisation** | In-scope items get a queue boost that grows as the exam nears; never-reviewed in-scope items get the largest           | §4.1  |
| **Exam-due**       | If the student sets a target above the scheduler's 0.9, items are reviewed earlier, when they fall below _that_ target | §4.2  |
| **Scope**          | Out-of-scope items get no boost; the exam's topics are favoured                                                        | §4.3  |

What it deliberately does **not** do at the default target of 0.9: create extra reviews of items that FSRS would already bring back on time. Section 3 explains why that would be counter-productive.

---

## 2. Closed forms

Let `exam_at` be the start of the exam's local day and `t_exam = (exam_at − last_review_at)` in days. With FSRS-6 ([04](04-scheduler.md) §4.1):

```
R_exam(item) = R( t_exam , S ) = (1 + factor · t_exam / S) ^ decay          0 if never reviewed
```

Solving `R_exam ≥ T` for stability gives a **closed form**:

```
R_exam ≥ T   ⟺   S  ≥  t_exam / m(T)           where  m(T) = (T^(1/decay) − 1) / factor
```

`m(T)` is the "interval modifier" of the library: the interval at retention `T` in units of `S`.

| Target T | m(T)      | Stability needed to be safe, for `t_exam = 20` |
| -------- | --------- | ---------------------------------------------- |
| 0.80     | 3.316     | 6.0 days                                       |
| 0.85     | 1.906     | 10.5 days                                      |
| **0.90** | **1.000** | **20.0 days**                                  |
| 0.95     | 0.403     | 49.7 days                                      |

The headline consequence at the default target:

> **An item is safe on exam day if and only if its stability is at least the number of days from its last review to the exam.**

Raising the target from 0.90 to 0.95 isn't a 5 % effort increase — it needs 2.5× the stability for the same horizon, hence far more reviews. The UI should show that trade-off when the student edits the target.

```
shortfall(item)       = max(0, T − R_exam)                 ∈ [0, T]
shortfall_norm(item)  = shortfall / T                      ∈ [0, 1]
```

(For the dashboard, "at target" means `R_exam ≥ T`. All computations use fractional days.)

---

## 3. Worked examples, and two corrections to the explainer

### 3.1 Exam in 20 days, three items just reviewed

Real FSRS-6 values (`ts-fsrs@5.4.2` defaults) against the explainer's (illustrative FSRS-4) values:

| Item | S (days) | `R_exam` real | Explainer | Verdict (T = 0.9) | Shortfall | Naturally due in         |
| ---- | -------- | ------------- | --------- | ----------------- | --------- | ------------------------ |
| X    | 25       | **0.915**     | 0.918     | safe (S ≥ 20)     | 0         | 25 days (after the exam) |
| Y    | 6        | **0.800**     | 0.730     | below             | 0.100     | 6 days                   |
| Z    | 3        | **0.732**     | 0.574     | below             | 0.168     | 3 days                   |

The qualitative picture holds; the magnitudes are milder because the FSRS-6 curve has a heavier tail ([04](04-scheduler.md) §6.5).

### 3.2 Correction 1 — `R_exam` does not "drift up as the exam approaches"

`revision-engine-explained.md` §8 says: _"as exam day nears, `t` shrinks and `R_exam` drifts up for everything."_ That is wrong. `t_exam = exam_at − last_review_at` is fixed until the item is reviewed again. Do nothing and the exam-day forecast stays exactly where it is. It changes **only** when a review happens (new `S`, new `last_review_at`).

What does change with time is the **runway left to fix** a shortfall. That is what the queue's `ramp` captures ([§4.1](#41-the-exam-term)).

### 3.3 Correction 2 — do not review Y and Z today

The explainer says Y and Z _"get pulled forward even if their normal due dates wouldn't have surfaced them yet."_ But Y is naturally due in 6 days and Z in 3, both well before the exam on day 20. Reviewing them **today** would happen at `R ≈ 1`, where the stability gain is almost zero (the `e^{w10(1−R)} − 1` term; [04](04-scheduler.md) §6.3 shows early review gives ×1.84 where on-time gives ×3.20). The schedule will bring them back at the efficient moment.

General rule at target 0.9: **an item with `R_exam < 0.9` always crosses `R = 0.9` before the exam**, so it becomes due before the exam without any help. Exam mode needs to help only when (a) capacity is short, (b) the target is higher than 0.9, or (c) the item has never been reviewed.

### 3.4 Exam in 5 days — exam terms

`ramp = exp(−5/10) = 0.607`. Queue term `= ramp · (0.5 + 0.5 · shortfall_norm)` ([§4.1](#41-the-exam-term)); the last column is the contribution to priority (`w2 = 2`).

| Item                            | S   | Last review | `t_exam` | `R_exam` | shortfall_norm | exam_term | × w2     |
| ------------------------------- | --- | ----------- | -------- | -------- | -------------- | --------- | -------- |
| X                               | 25  | 2 d ago     | 7        | 0.963    | 0              | 0.303     | 0.61     |
| Y                               | 6   | 3 d ago     | 8        | 0.879    | 0.023          | 0.310     | 0.62     |
| Z                               | 3   | 1 d ago     | 6        | 0.846    | 0.060          | 0.321     | 0.64     |
| W                               | 40  | 10 d ago    | 15       | 0.953    | 0              | 0.303     | 0.61     |
| Q (S = 1, last review 25 d ago) | 1   | 25 d ago    | 30       | 0.591    | 0.344          | 0.408     | 0.82     |
| U (never reviewed)              | —   | —           | —        | 0        | 1              | **0.607** | **1.21** |

Reading it: every in-scope seen item gets about +0.6 priority over an unrelated item at this distance; shortfall nudges it a little; **unseen in-scope items get twice that**, which is what makes new exam material get introduced. Out-of-scope items get 0. The terms are modest next to `overdue_pressure` (0 – 10): exam mode steers, it does not dictate.

---

## 4. Exam mode in the queue

### 4.1 The exam term

```
for each active exam e (exam_at > now) whose scope contains the item's topic:
    d_e       = (exam_at − now) in days
    ramp      = exp(−d_e / 10)                                   10 days ≈ the horizon at which cramming starts to matter
    term_e    = ramp · ( 0.5 + 0.5 · shortfall_norm(item, e) )
exam_term     = max_e term_e                                      0 if no exam covers the item
```

| Days to exam | 30   | 20   | 14   | 10   | 5    | 2    | 1    |
| ------------ | ---- | ---- | ---- | ---- | ---- | ---- | ---- |
| `ramp`       | 0.05 | 0.14 | 0.25 | 0.37 | 0.61 | 0.82 | 0.90 |

At 30 days out the exam is nearly invisible to the ranker; at 5 days it is a clear preference; at 1 day it is near the maximum. `τ = 10` is a hand-set constant to tune ([11](11-decisions.md) D-05).

### 4.2 Exam-due items

Each exam stores a `target_retention` (default 0.9). Normal due-ness is "`R` has fallen to the scheduler's 0.9". An in-scope item is **exam-due** when it has fallen to the exam's target instead:

```
exam-due ⟺ in scope ∧ exam in the future ∧ not already due ∧ R(now) < target_e
```

- At the default `target_e = 0.9` this set is empty by construction (`R < 0.9` ⟹ already due).
- At `target_e = 0.95`, items are pulled in when `R` falls below 0.95 — `0.403 · S` days after their last review instead of `S` — roughly 2.5× as many reviews. That is the lever a student pulls for a high-stakes exam.
- Exam-due items join the old pool of the selection step ([06](06-queue-ranker.md) §6) and are ranked normally.

### 4.3 Scope and multiple exams

- Scope = `exams.topic_ids`. An item with `topic_id = null` is never in scope; exam setup is a Phase 3 feature and depends on Anurag's topic tagging landing in the same phase ([10](10-implementation-plan.md) §6).
- Multiple concurrent exams are allowed (Physics on 12 Nov, Chemistry on 20 Nov). An item covered by several takes the **maximum** term. Forecasts are per exam.
- Past exams (`exam_at ≤ now`) are inactive for the queue and are hidden by default; history stays.

### 4.4 Never-reviewed in-scope items

`R_exam = 0`, so `shortfall_norm = 1` and `exam_term = ramp` — the largest possible. They compete in the **new pool**, ordered ahead of out-of-scope new items. The new-item cap (≤ 25 % of the session, [06](06-queue-ranker.md) §6) still applies, which is why the forecast in §5 can say "you cannot reach target at your current pace" — and show what pace would.

---

## 5. The forecast — a pure simulation

The dashboard question is not "what is `R_exam` now?" but **"if I keep studying, where will I be, and how much do I need to study?"** Because the scheduler is a pure function, we can answer it by running the scheduler forward over the days that remain.

### 5.1 Algorithm

```ts
function simulatePlan(items: SimItem[], o: { today: Date; daysLeft: number; capacityPerDay: number;
                                              sched: Scheduler; assumed: Grade /* Good */ }): SimResult {
  const st = items.map(i => i.state);                       // clones; never mutate real state
  const perDay: number[] = [];
  for (let d = 0; d < o.daysLeft; d++) {
    const dayStart = addDays(o.today, d), dayEnd = addDays(dayStart, 1);
    const at = d === 0 ? max(now, dayStart + 12h) : dayStart + 12h;
    const due = indices where seen(st[i]) && st[i].due_at < dayEnd
                 sorted by o.sched.retrievability(st[i], at) ascending;       // most at risk first
    const fresh = indices where !seen(st[i]);                                 // fixed order
    const chosen = [...due, ...fresh].slice(0, o.capacityPerDay);             // reviews first, then new
    for (const i of chosen) st[i] = o.sched.next(st[i], o.assumed, at);
    perDay.push(chosen.length);
  }
  const rExam = st.map(s => seen(s) ? o.sched.retrievability(s, examAt) : 0);
  return { perDay, rExam, atTarget: count(rExam, r => r >= T) };
}
```

Policy choices, all stated in the UI as assumptions:

| Assumption                                                                         | Why                                                                                    |
| ---------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------- |
| Every simulated review is graded **Good**                                          | The optimistic, deterministic baseline; a probabilistic version would need Monte Carlo |
| **Reviews before new items** each day                                              | The same instinct as the queue's backlog override                                      |
| Within reviews, **lowest `R` first**                                               | The items most at risk of being forgotten                                              |
| One review per item per day                                                        | Matches the daily-session model                                                        |
| Reviews happen at midday                                                           | Fractional timing matters little at day granularity                                    |
| Days `today … exam_day − 1` are study days; the exam is at the start of `exam_day` | Conservative: no credit for exam-morning review                                        |

### 5.2 Required capacity — binary search

```
required_per_day = min C ∈ [0, N_items]  such that  simulatePlan(items, capacity = C).atTarget == N_items
```

Monotone enough in practice (more capacity cannot hurt under this policy); the search verifies that `C − 1` fails. ~log₂(N) simulations of O(D · N log N) each — for 2 000 items and 30 days, tens of milliseconds. Cache per `(exam_id, local_date, state hash)` for 10 minutes; compute on demand.

If even `C = N_items` cannot reach the target (exam tomorrow with many unseen items), the plan is **infeasible**: report the best achievable share and by how much.

### 5.3 Lapses are real — the safety factor

The simulation assumes success. In reality each lapse costs an extra review. So the _recommended_ figure scales the required one by the student's own lapse rate:

```
λ = fraction of Again grades among the user's last 200 solo reviews      (prior 0.15 if fewer than 30)
recommended_per_day = ceil( required_per_day · (1 + λ) )
minutes_per_day     = recommended_per_day · avg_cost_sec / 60
```

This is a first-order correction, not a model of failure cascades. Both numbers are shown; the assumptions are listed beside them.

### 5.4 Example (prototype run on a synthetic set)

100 in-scope items — 60 already learned (random stabilities 1 – 31 days, reviewed 0 – 20 days ago), 40 never seen — exam in 14 days.

| Scenario                               | Items ≥ 0.9 at exam | Mean `R_exam` |
| -------------------------------------- | ------------------- | ------------- |
| Student does nothing more              | 15 / 100            | 0.51          |
| Capacity 5 reviews/day                 | 72 / 100            | 0.72          |
| **Capacity 10 reviews/day (required)** | **100 / 100**       | **0.95**      |
| Capacity 15 / 20                       | 100 / 100           | 0.94          |

Required daily plan at capacity 10: `[10, 10, 10, 10, 10, 10, 10, 10, 10, 10, 5, 7, 9, 5]` — 126 reviews in total. The front-loading is the new items being introduced while capacity is free; the tail is second and third reviews of items introduced earlier. With a 12 % lapse rate: recommended = ⌈10 × 1.12⌉ = ⌈11.2⌉ = 12. (Illustrative; not real student data.)

---

## 6. API

```ts
// POST /api/exams
type ExamInput = {
  exam_date: string /* YYYY-MM-DD, local */;
  topic_ids: string[];
  target_retention?: number; /* 0.8–0.97, default 0.9 */
};
// GET /api/exams                 → Exam[]   (active first)
// PATCH /api/exams/:id           → partial ExamInput
// DELETE /api/exams/:id
// GET /api/exams/:id/forecast    → ExamForecast

type ExamForecast = {
  exam: {
    id: string;
    exam_date: string;
    days_left: number;
    target_retention: number;
    topic_ids: string[];
  };
  items: { total: number; seen: number; unseen: number };
  if_nothing_more: {
    at_target: number;
    mean_r_exam: number;
    histogram: number[]; /* 10 buckets of R_exam */
  };
  plan: {
    feasible: boolean;
    required_per_day: number | null;
    recommended_per_day: number | null;
    minutes_per_day: number | null;
    per_day: number[];
    at_target_with_plan: number;
    mean_r_exam_with_plan: number;
  };
  at_current_pace: { slots_per_day: number; at_target: number; mean_r_exam: number };
  status: "on_track" | "tight" | "behind" | "infeasible" | "exam_passed" | "no_items";
  assumptions: string[]; // 'all reviews graded Good', 'one review per item per day', …
  scheduler_version: string;
  computed_at: string;
};
```

`status`:

| Status                     | Rule                                                        |
| -------------------------- | ----------------------------------------------------------- |
| `on_track`                 | current slots/day ≥ `recommended_per_day`                   |
| `tight`                    | `required_per_day` ≤ slots/day < `recommended_per_day`      |
| `behind`                   | slots/day < `required_per_day`, but a plan exists           |
| `infeasible`               | not all items can reach target even with unlimited capacity |
| `exam_passed` / `no_items` | housekeeping                                                |

Validation: `exam_date` must be today or later; `topic_ids` non-empty and readable by the user; `target_retention` clamped to [0.8, 0.97]. Setting `exam_date` to today yields `daysLeft = 0`: no plan, only the `if_nothing_more` block.

---

## 7. Dashboard panel 4 contract

[08](08-analytics.md) §5 renders this: the `R_exam` histogram (now vs with plan), one headline sentence from `status`, the daily plan as a bar series, and the assumptions as a footnote. The sentence set is part of the API contract so Anurag's UI can render without logic:

| Status     | Sentence template                                                                         |
| ---------- | ----------------------------------------------------------------------------------------- |
| on_track   | "On track: at your pace, {n}/{total} items should be at {T}% on {date}."                  |
| tight      | "Tight: you need ~{required}/day; plan for {recommended} to allow for mistakes."          |
| behind     | "Behind: at {slots}/day only {n}/{total} reach {T}%. {minutes} min a day gets you there." |
| infeasible | "Not enough time: at best {n}/{total} items can reach {T}% by {date}."                    |

---

## 8. Edge cases

| Case                                  | Behaviour                                                                                                              |
| ------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| Exam date in the past                 | `exam_passed`; excluded from queue and forecast lists                                                                  |
| Exam today                            | `daysLeft = 0`; forecast shows `if_nothing_more` only; the term uses `ramp = exp(−d/10)` with `d` fractional ⇒ near 1  |
| Exam tomorrow                         | one planning day; likely `infeasible` if many unseen                                                                   |
| Scope contains topics with no items   | ignored; if scope has zero items, `no_items`                                                                           |
| Items retired after exam creation     | drop out of the forecast on the next call                                                                              |
| Item added to a scope topic later     | counted as unseen; changes the forecast (and the required capacity)                                                    |
| Student edits `target_retention`      | forecast recomputed on the next call; cache key includes it                                                            |
| SM-2 active for the user              | forecast runs through the proxy curve ([04](04-scheduler.md) §7.2) and sets `assumptions += 'approximate: SM-2 proxy'` |
| Mixed scheduler versions across items | each state uses its own scheduler via the registry                                                                     |
| Time zone                             | `exam_at = start of exam_date in the user's tz`; DST-free for IST, handled by the tz library elsewhere                 |

---

## 9. Limitations

- **Optimism.** Grade-Good-always overstates success; the lapse factor is a first-order patch.
- **Equal item weight.** Exams don't weight topics equally; the MVP has no per-topic importance. (Parking lot.)
- **Recall ≠ exam score.** `R_exam` is the probability of recalling an item _in the form our items test it_. Essay-style or application-style exam questions are not modelled.
- **Day granularity** and a single review per item per day.
- **Default FSRS parameters** rather than fitted ones; the evaluation ([09](09-evaluation.md)) checks how well-calibrated the predicted `R` is, which bounds the trust placed in the forecast.
- **New-item recall.** Newly introduced items are assumed to respond like the average first review (first grade _Good_, `S0 = 2.3`).

---

## 10. Tests

| Kind        | What                                                                                                                                                                                                                   |
| ----------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Closed form | for random `(S, t, T)`: `R(t,S) ≥ T ⟺ S ≥ t / m(T)` (tolerance 1e-9); at `T = 0.9`, `S ≥ t`                                                                                                                            |
| Golden      | the §3.1 and §3.4 tables, including `exam_term` values                                                                                                                                                                 |
| Properties  | `R_exam` unchanged by the passage of time with no review; a successful review never lowers `R_exam` when it happens before the exam; `exam_term` is 0 out of scope, non-decreasing as the exam nears (fixed item), ≤ 1 |
| Plan        | determinism; `capacity = ∞` maximises `at_target`; `required_per_day` fails at `C − 1` and passes at `C`; input states are not mutated; `daysLeft = 0` handled                                                         |
| Contract    | `ExamForecast` fixtures validate; status rules produce the template inputs                                                                                                                                             |
| Integration | exam creation changes the next session's `exam_term` features, visible in the persisted plan; an exam-due item appears only when `target > 0.9`                                                                        |
