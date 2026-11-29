# 06 · Daily queue — ranking, budgeting and interleaving

> **Package:** `packages/revision/queue/` · **API:** `POST /api/review/session`, `GET /api/review/next` · **Owner:** Vaibhav · **Phase:** placeholder queue in 1, full ranker in 3
> **Question this answers:** out of every item the student could review, _which ones, in what order, within how many minutes, today?_

Filtering by due date is not a revision engine. On a bad week dozens of items are "due"; showing them all takes an hour and the student quits. The queue's job is to produce a **bounded, well-ordered, explainable** list for _now_. The single most important constraint is the **time budget** (`mvp-spec-v0.2.md` §7.5).

---

## 1. Pipeline

```mermaid
flowchart TD
  L["Load: card_state rows (all seen items)<br/>+ eligible never-reviewed items<br/>+ active exams + settings"] --> F["Extract features per candidate<br/>overdue · exam · misconception · weakness · coverage"]
  F --> S["Score<br/>priority = Σ wᵢ · featureᵢ"]
  S --> R["Rank<br/>priority desc, stability asc, id asc"]
  R --> N["Compute slots N from the time budget"]
  N --> X["Select<br/>new ≤ 25% · misconception reserve 15%<br/>backlog override · short-answer cap"]
  X --> T["Trim to time budget"]
  T --> I["Interleave topics<br/>greedy, priority-preserving"]
  I --> P["Persist plan with features<br/>review_sessions"]
```

Everything between "Load" and "Persist" is **pure functions over in-memory arrays**: `extractFeatures`, `score`, `rank`, `select`, `interleave`. Only `buildSession` touches the DB. That is what makes the golden test in §9 possible: it feeds feature vectors straight into `rank`.

```
packages/revision/src/queue/
  features.ts     pure   extractFeatures(candidate, ctx) -> Features
  rank.ts         pure   score(f, weights), rank(cands)
  select.ts       pure   select(ranked, { N, caps, coldStart })
  interleave.ts   pure   interleave(selected)
  budget.ts       pure   slotsFor(budget, costModel), trim(selected, budget)
  session.ts      IO     buildSession / nextInSession / extendSession
```

---

## 2. Candidate pools

All time comparisons use the student's **local day** (`revision_settings.timezone`, default `Asia/Kolkata`; [11](11-decisions.md) D-22).

```
cutoff = start of the NEXT local day          // "due today" = due before cutoff
```

| Pool                     | Definition                                                                                                                                                                                                                                        | Source                 |
| ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------- |
| **Due**                  | seen item, not retired, `due_at < cutoff`                                                                                                                                                                                                         | `card_state`           |
| **Misconception (open)** | seen item with `misconception_until IS NOT NULL` and `< cutoff`                                                                                                                                                                                   | `card_state`           |
| **Exam-due**             | seen item, not due, in an active exam's scope, with `R(now) < target_e` — it has fallen below the _exam's_ retention target before its normal 0.9 due date. Empty unless the exam target exceeds the scheduler's 0.9 ([07](07-exam-mode.md) §4.2) | computed               |
| **New**                  | item in a source the user can read, with **no** `card_state` row, not retired                                                                                                                                                                     | `items` ⟕ `card_state` |

`Due ∪ Misconception ∪ Exam-due` = the **old pool** (items with memory state). A misconception item is _also_ due in the sense that its effective due date is `LEAST(due_at, misconception_until)`.

**Loading strategy — load everything, compute in memory.** The feature `topic_weakness` needs the mean retrievability of _every_ seen item in a topic, so we load all of a user's `card_state` rows (joined to item type, topic and source) in one query. Order of magnitude: a heavy user has 5–10 k rows; extracting features is a few milliseconds. No caching, no precomputation, no background job. The new-item pool is capped at the first 200 items in a fixed order (newest source first, then reading order within the source).

The user's **bank** is items from sources they can read _plus_ items they hold a `card_state` for (answered in a duel). Items from the second group appear in the queue, but their citation is shown only if the user can read the source ([build-plan §7.3](../build-plan.md)).

> **As built (D-46):** the old pool holds only cards whose item the user can read, because `recordReview()` refuses the others; identical while access is owner-only. **Empty plans (D-47):** a saved plan that is still empty is rebuilt on the next call, so "built once a day" holds for every non-empty plan.

---

## 3. Features

Each candidate gets five numbers. All are clamped to the stated range.

### 3.1 `overdue_pressure` ∈ [0, 10]

```
overdue_pressure = min( max(0, now − due_at) [days] / max(S, 0.1) ,  OVERDUE_CAP = 10 )
new items → 0
```

Overdue **relative to how fragile the memory is**, not a flat day count. An item with `S = 2` that is 4 days late scores 2.0; an item with `S = 60` that is 4 days late scores 0.07. Using the 0.9-retention scale, `due_at` is the moment `R` crossed 0.9.

- `S` comes from `scheduler.stabilityDays(state)`, so the feature works for any scheduler.
- **Why the cap.** A failed item has `S ≈ 0.2`; one day late would score 5, two days 10 and so on without bound, and a single feature would swamp the other four. Capped at 10, still the largest contribution possible but finite. (Not in v0.2; [11](11-decisions.md) D-16. The golden test passes with or without the cap.)

### 3.2 `exam_term` ∈ [0, 1]

```
for each active exam e whose scope contains the item's topic and e.exam_at > now:
    d_e              = days from now to e.exam_at
    R_exam           = scheduler.retrievability(state, e.exam_at)       0 for never-reviewed
    shortfall_norm   = max(0, target_e − R_exam) / target_e
    ramp             = exp( − d_e / EXAM_TAU_DAYS )                     τ = 10 days
    term_e           = ramp · ( SCOPE_SHARE + (1 − SCOPE_SHARE) · shortfall_norm )      SCOPE_SHARE = 0.5
exam_term = max over exams of term_e          (0 if no exam covers the item)
```

A **time factor** (how close is the exam) times a **scope-and-shortfall factor**: half of the weight is simply "this item is on the exam", half is "and its predicted exam-day recall is below target". Without the scope half, an in-scope item that is already safe would get no preference over an unrelated one, and the queue would not favour the exam's topics as it approaches. With the real FSRS-6 curve the shortfall half is small for seen items (typically 0.01–0.3 after normalisation) because FSRS already schedules them on time, and it is large (= 1) for never-reviewed in-scope items. The term reorders candidates that are _already_ eligible; it does not by itself make a just-reviewed item eligible (reviewing at `R ≈ 1` gains almost nothing — [04](04-scheduler.md) §6.3). Details, worked numbers and two corrections to the explainer in [07](07-exam-mode.md) §3–§4. This replaces the undefined `exam_proximity(topic)` in v0.2 §7.5.

### 3.3 `misconception_flag` ∈ {0, 1}

`1` iff `misconception_until IS NOT NULL` and `< cutoff`. Set by the write path ([05](05-review-pipeline.md) §6).

### 3.4 `topic_weakness` ∈ [0, 1]

```
topic_weakness(T) = 1 − mean_{i ∈ seen items of T}  R(i, now)           0 if T has no seen items
topic key T       = item.topic_id  ??  'src:' + source_id               (until Anurag tags topics)
```

Every item inherits its topic's value. This lifts items from topics that are weak **on average**, not just individually overdue ones.

### 3.5 `coverage_debt` ∈ {0, 1}

`1` for never-reviewed items. Ensures new material is not starved forever by a growing backlog (within the selection rules of §6, which also protect against over-introduction).

---

## 4. Priority

```
priority = w1 · overdue_pressure
         + w2 · exam_term
         + w3 · misconception_flag
         + w4 · topic_weakness
         + w5 · coverage_debt
```

| Weight            | Default | Contribution range |
| ----------------- | ------- | ------------------ |
| w1 overdue        | **1.0** | 0 … 10             |
| w2 exam           | **2.0** | 0 … 2              |
| w3 misconception  | **5.0** | 0 or 5             |
| w4 topic weakness | **1.0** | 0 … 1              |
| w5 coverage       | **0.5** | 0 or 0.5           |

Reading the scale:

- A **misconception** (5 + weakness) outranks anything that is less than ~5 stabilities overdue — it dominates most ties, as intended.
- A **catastrophically overdue** item (≥ 5 stabilities) outranks a misconception: its memory is so degraded that a wrong belief is, for now, the lesser problem. This is the behaviour the golden test pins (item B beats item C).
- **Exam urgency** contributes at most 2 — enough to reorder within a topic and to pull a weak, exam-relevant item above an unremarkable due item, not enough to override a misconception.

Weights are **hand-set constants** (v0.2 §7.5). They are not learned; tuning them is a documented next step ([§10](#10-explainability-and-future-tuning)).

**Deterministic ordering:** `priority` descending, then `stabilityDays` ascending (more fragile first), then `item_id` ascending. Identical inputs always yield an identical plan.

---

## 5. Time budget → number of slots

The budget is in **minutes** (default 15; stored in `revision_settings`, 5–60). Everything else is counted in slots, so we convert once.

```
cost_sec(item)   = clamp( median_latency_ms(user, type)/1000  or  prior[type] ,  5 , 120 )  +  FEEDBACK_SEC
                   prior = { mcq: 20, cloze: 20, short: 60 }       FEEDBACK_SEC = 10  (reading the reveal)
avg_cost_sec     = mean cost over the user's last 100 solo reviews        (prior 30 s)
N                = floor( budget_sec / avg_cost_sec )
```

Defaults: 900 s ÷ 30 s = **N = 30**. (The explainer's "~1.5 min/item → 10 items" was a rough placeholder; measured costs replace it automatically as the student's history grows.) The session is built once per day, before any review, so there is nothing to subtract; "study more" ([§8](#8-session-lifecycle)) simply adds another `N`.

After selection, **trim**: while `Σ cost_sec(selected) > budget_sec · 1.15`, drop the lowest-priority item that is not part of the misconception reserve. Short-answer items cost more than the average and are also capped (§6), so trimming rarely fires.

---

## 6. Selection

Input: ranked old pool, ranked new pool, `N`. Output: the chosen items.

`mvp-spec-v0.2.md` asks for a "~60 % due / ~25 % new / ~15 % misconception" mix and a backlog override. Implemented literally as hard per-pool quotas, that mix has two problems: when the override removes the new quota the freed slots are wasted, and capping misconceptions at 15 % would contradict their "forced next-day review" rule. So the mix is implemented as **a cap, a reserve and a remainder** ([11](11-decisions.md) D-09):

```
oldPool    = due ∪ misconception ∪ exam-due             (ranked)
misPool    = oldPool items with the misconception flag
newPool    = never-reviewed items                       (ranked)

newCap      = coldStart ? N : round(0.25 · N)           // new items ≤ 25 % of the session
qNew        = min( |newPool| , max(0, min(N − |oldPool| , newCap)) )
qOld        = N − qNew
misReserve  = min( |misPool| , round(0.15 · N) )

pick:  top misReserve items from misPool                // reserved slots
       then top (qOld − picked) from oldPool            // everything else, by priority;
                                                        // extra misconceptions win here via w3
       then top qNew from newPool
       (a short-answer item is skipped once SHORT_ANSWER_SESSION_CAP = 4 are picked)
```

What each rule is for:

| Rule                           | Effect                                                                                                                                         |
| ------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| `qNew ≤ N − \|oldPool\|`       | **New items only take slots old items don't need.**                                                                                            |
| `\|oldPool\| ≥ N` ⇒ `qNew = 0` | **Backlog override** (v0.2): dig out before adding. The plan records `backlog: true` and the UI says so.                                       |
| `newCap = 25 % of N`           | A rate limiter on future load — every new item creates future reviews.                                                                         |
| `misReserve`                   | Misconceptions are guaranteed a slot even in a heavy backlog; more than that compete in the old pool where `w3` puts them first.               |
| `coldStart`                    | A user with < 20 solo reviews in total gets `newCap = N`. On day one there is nothing to review and we must not hand a new user six questions. |
| Short-answer cap               | LLM cost and grading latency; also a quality guard.                                                                                            |

Consequence to accept: **a session can be shorter than `N`** when little is due and new items are capped. That is intended; the "study more" action ([§8](#8-session-lifecycle)) raises the cap on demand.

---

## 7. Interleaving

Presenting items grouped by topic (blocked practice) retains worse than alternating topics (interleaved practice) — a citable result and a visible design choice for the report. After selection, order the items so that **no two consecutive items share a topic when avoidable, while staying as close to priority order as possible**:

```
pool = selected items sorted by priority desc
result = []; last = null
while pool not empty:
    pick the first item in pool whose topic ≠ last      (highest priority that avoids a repeat)
    if none exists: pick the first item in pool          (only repeats remain)
    move it to result; last = its topic
```

O(n²) with n ≤ 60. Properties (tested): nothing is lost or duplicated; an adjacent repeat occurs **only** if every remaining item shares that topic; it is greedy, not optimal, which is fine — the cost of a rare avoidable repeat is nil.

---

## 8. Session lifecycle

The plan is computed **once** per local day and persisted, so the screen can show stable progress and the same items come back if the student closes the tab.

```
review_sessions(id, user_id, local_date, budget_sec, plan jsonb, meta jsonb, extended_count, created_at)
UNIQUE (user_id, local_date)
```

```jsonc
// plan[]  — ordered
{ "item_id": "…", "category": "review|misconception|new", "topic_key": "…",
  "priority": 6.5, "features": { "overdue": 5.0, "exam": 0.6, "mis": 0, "weak": 0.3, "cov": 0 } }
// meta
{ "ranker_version": "ranker-v1", "config_hash": "…", "N": 30, "qNew": 6, "qOld": 24,
  "misReserve": 4, "backlog": false, "avg_cost_sec": 30, "exam_ids": ["…"] }
```

| Action                       | Behaviour                                                                                                                                                                                                                                                |
| ---------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `POST /session`              | Get-or-create today's row. First call of the day builds the plan; later calls return it with fresh progress.                                                                                                                                             |
| `GET /next`                  | First plan entry that is **not yet answered**, **not pending** (`review_pending`), **not retired**, and still eligible. "Answered" is derived: a solo `review_log` row for that item with `reviewed_at ≥ session.created_at`. No extra write per answer. |
| Lazy re-validation           | An entry whose `card_state` changed outside the session (e.g. answered in a duel) and is no longer due or flagged is skipped silently.                                                                                                                   |
| Day rollover                 | A new local date creates a new session; yesterday's unanswered items are simply still in the pool. No carry-over logic.                                                                                                                                  |
| `POST /session/extend`       | "Study more": recompute selection over candidates **not already in the plan**, with `N_ext = floor(budget_sec / avg_cost)` and `newCap = N_ext`; append to `plan`; `extended_count += 1`.                                                                |
| Items created mid-day        | Not added until tomorrow or an extension.                                                                                                                                                                                                                |
| Exam created/changed mid-day | Takes effect in the next session (or an extension).                                                                                                                                                                                                      |
| Two tabs                     | Same plan; 30 s duplicate guard on answers ([05](05-review-pipeline.md) §10).                                                                                                                                                                            |

`done_for_today` is returned when every plan entry is answered or skipped; `can_extend` is true when the pools still contain candidates.

**Phase 1 version.** Before the ranker exists, `GET /next` is a thin shim: due items oldest-first, then new items, no persisted session. The route and payload shapes are identical, so Anurag's and Vaibhav's UI don't change when Phase 3 swaps the implementation behind it.

---

## 9. Worked examples

### 9.1 The golden test — ranking

Exam on Thermodynamics in 5 days. Weights `(1, 2, 5, 1, 0.5)`. Feature values are injected directly (the explainer's `exam_proximity` of 0.6 for Thermo items is simply the value of `exam_term` for those items; for reference, `exp(−5/10) = 0.61` is what a fully-uncovered item would get).

| Item  | Topic        | overdue    | exam | mis | weak | cov | **priority** | arithmetic              |
| ----- | ------------ | ---------- | ---- | --- | ---- | --- | ------------ | ----------------------- |
| **B** | Thermo       | 10/2 = 5.0 | 0.6  | 0   | 0.3  | 0   | **6.5**      | 5.0 + 1.2 + 0 + 0.3 + 0 |
| **C** | Optics       | 0          | 0    | 1   | 0.6  | 0   | **5.6**      | 0 + 0 + 5 + 0.6 + 0     |
| **A** | Thermo       | 2/4 = 0.5  | 0.6  | 0   | 0.3  | 0   | **2.0**      | 0.5 + 1.2 + 0.3         |
| **E** | Thermo       | 0          | 0.6  | 0   | 0.3  | 0   | **1.5**      | 1.2 + 0.3               |
| **F** | Optics       | 0.2        | 0    | 0   | 0.6  | 0   | **0.8**      | 0.2 + 0.6               |
| **D** | Optics (new) | 0          | 0    | 0   | 0    | 1   | **0.5**      | 0.5                     |

**Expected order: B → C → A → E → F → D.** A prototype of `rank` reproduces exactly these priorities and this order. This is the Phase 3 exit-criterion test.

### 9.2 Selection and interleaving on that set

`N = 4`. Old pool = {B, C, A, E, F} (5 items) ≥ N ⇒ **backlog**: `qNew = 0`, `qOld = 4`. `misReserve = min(1, round(0.6)) = 1`.

1. Reserve: C (the only misconception).
2. Fill old to 4 by priority: B, A, E.
3. D (new) is dropped; F falls just below the cut.

Selected `{C, B, A, E}` → interleave from priority order B, C, A, E: B (Thermo), then C (Optics, differs), then A (Thermo), then E (Thermo — every remaining item is Thermo, repeat unavoidable) → **B C A E**.

### 9.3 A heavy backlog

`N = 10`, 14 due items, 3 open misconceptions, 20 new. Old pool = 17 ≥ 10 ⇒ backlog, `qNew = 0`, `misReserve = round(1.5) = 2`. Reserve takes 2 misconceptions; the third (priority 5 + 0.2) outranks every due item and takes the next slot; the other 7 slots go to the highest-priority due items. Result: **10 items, 3 misconceptions, 7 due, 0 new**, topics alternating T3 T1 T2 T1 T2 T1 T3 T2 T3 T2 (prototype output).

### 9.4 A light day

`N = 30`, 12 due, 2 misconceptions, 40 unseen. Old pool = 14 < 30. `newCap = round(0.25 · 30) = 8` and `N − |old| = 16`, so `qNew = min(16, 8) = 8`. Session = 14 old + 8 new = **22 items** (≈ 11 minutes). The other 8 slots stay empty on purpose. "Study more" adds up to `N` more with the new-item cap lifted.

### 9.5 A brand-new user

0 reviews ⇒ cold start, `newCap = N = 30`, old pool empty ⇒ `qNew = min(|new|, min(30, 30)) = 30` (or however many items exist).

---

## 10. Explainability and future tuning

**Why am I seeing this?** Each plan entry stores its features, so the review screen can show one line chosen by the largest weighted contribution:

| Largest contributor | Message                                                             |
| ------------------- | ------------------------------------------------------------------- |
| misconception       | "You were sure about this and got it wrong — let's check it again." |
| overdue             | "Due 3 days ago; your memory of this is fading."                    |
| exam                | "Your exam is in 5 days and your predicted recall here is 74 %."    |
| weakness            | "One of your weaker topics."                                        |
| coverage            | "New question from <source title>."                                 |

**Weights are not learned in the MVP.** But the data to learn them is collected for free: every session stores `(features, position, shown)` and the review log stores the outcome. A later study could fit `w` against "reviews that prevented a lapse" — with an honest caveat about selection bias (we only observe outcomes for items we chose to show). This is the "Tuning `w1..w5`" parking-lot item in `build-plan.md` §12.

---

## 11. Tests

| Kind                                                                                             | What                                                                                                                                                                                                                                                                                                                                                        |
| ------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Golden**                                                                                       | §9.1 — `rank` on the six feature vectors returns `B C A E F D` with the exact priorities. Fails the Phase 3 exit criterion if it ever changes.                                                                                                                                                                                                              |
| Feature units                                                                                    | `overdue_pressure` (late/not late/new/S floor/cap); `topic_weakness` (empty topic, single item, mixed); `exam_term` (see [07](07-exam-mode.md) §10); misconception flag boundary at `cutoff`                                                                                                                                                                |
| **Selection properties** (randomised, ≥ 3000 cases — a prototype ran 3000 with **0 violations**) | number picked ≤ `N`; no duplicate items; short-answer count ≤ 4; new ≤ 25 % of `N` unless cold start; old pool size ≥ `N` ⇒ no new items; every item up to `misReserve` is included; no free slot left while eligible old items remain (apart from the short-answer cap); interleaving loses nothing and repeats a topic back-to-back only when unavoidable |
| Determinism                                                                                      | same inputs ⇒ identical plan; ties broken by stability then id                                                                                                                                                                                                                                                                                              |
| Time zones                                                                                       | `cutoff` correct at local midnight, at UTC-vs-local day boundaries (IST is +05:30), and when `now` is exactly the cutoff                                                                                                                                                                                                                                    |
| Session                                                                                          | idempotent get-or-create under concurrent calls; extend never repeats an item; retired/pending items skipped; rollover at local midnight                                                                                                                                                                                                                    |
| Performance                                                                                      | 10 000 `card_state` rows: full `buildSession` under 150 ms on CI hardware                                                                                                                                                                                                                                                                                   |
