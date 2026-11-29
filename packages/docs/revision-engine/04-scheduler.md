# 04 · Scheduler — FSRS-6, SM-2 and the `Scheduler` interface

> **Package:** `packages/scheduler` · **Owner:** Vaibhav · **Phase:** interface in 0, FSRS + SM-2 in 1–2
> **Depends on:** nothing (no DB, no clock, no network). **Depended on by:** everything else in the engine.
> **Numbers in this doc** were computed by running `ts-fsrs@5.4.2` (implements FSRS-6) and a reference prototype of the adapter below. They are real outputs, not illustrations.

---

## 1. What the scheduler is for

The scheduler answers two questions about **one item for one student**, using only that item's memory state:

1. **After this review, what is the new memory state, and when is the item next due?** → `next()`
2. **If I test this item at time `at`, what is the probability it is recalled?** → `retrievability()`

Question 2 is the reason FSRS was chosen over SM-2. Exam mode ([07](07-exam-mode.md)), the mastery heatmap, the topic-weakness feature in the queue ([06](06-queue-ranker.md)), and the evaluation harness ([09](09-evaluation.md)) all call it with times other than "now".

The scheduler knows nothing about confidence, misconceptions, latency, topics, budgets or exams. It receives a **grade** (1–4) and a **timestamp**. Everything product-specific happens in `packages/revision` ([05](05-review-pipeline.md)), which turns signals into a grade.

---

## 2. The interface

```ts
// packages/scheduler/src/types.ts
export type Grade = 1 | 2 | 3 | 4; // Again | Hard | Good | Easy

/** Serialisable. Stored as card_state.state (jsonb). `kind` discriminates scheduler families. */
export interface CardState {
  kind: "fsrs" | "sm2" | "placeholder";
  last_review_at: string | null; // ISO-8601 UTC; null = never reviewed
  due_at: string | null; // ISO-8601 UTC; null = never reviewed
  reps: number; // total reviews applied
  lapses: number; // number of Again grades after the first review
}

export interface FsrsCardState extends CardState {
  kind: "fsrs";
  difficulty: number; // D, 1..10   (0 while new)
  stability: number; // S, days    (0 while new)
  scheduled_days: number; // the interval chosen at last review
}

export interface Scheduler {
  readonly version: string; // 'fsrs6-v1' | 'sm2-v1' | 'placeholder-v0'
  initial(): CardState; // state of an item that has never been reviewed
  next(state: CardState, grade: Grade, now: Date): CardState;
  retrievability(state: CardState, at: Date): number; // 0..1; 0 for a never-reviewed item
  stabilityDays(state: CardState): number; // S for FSRS, interval for SM-2; used by the ranker
}
```

`initial()` and `stabilityDays()` are additions to the three-member interface in `mvp-spec-v0.2.md` §7.3. The ranker needs `S` to compute overdue pressure without knowing which scheduler produced the state ([11](11-decisions.md) D-06).

### Purity rules (enforced, not advisory)

| Rule                                                                         | Why                                                                                            | How it is enforced                                                                                             |
| ---------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| No `Date.now()`, `new Date()` without arguments, `Math.random()`, `crypto.*` | Same inputs must give the same output, forever. Replay ([09](09-evaluation.md)) depends on it. | ESLint `no-restricted-globals` / `no-restricted-properties` for the package; unit test with frozen fake timers |
| No imports from `packages/db`, `packages/llm`, `fs`, `net`                   | Pure function of `(state, grade, now)`                                                         | `eslint-plugin-boundaries` rule in CI; see [02](02-architecture.md) §3                                         |
| Inputs are never mutated; outputs are new objects                            | Callers keep the old state for diffing and rollback                                            | Property test: `deepFreeze(input)` then call                                                                   |
| All fractions of a day are computed as `(a − b) / 86_400_000`                | One definition of "a day"                                                                      | Single `daysBetween()` helper                                                                                  |
| Fuzz disabled                                                                | Fuzz randomises intervals; replay would diverge                                                | `enable_fuzz: false` is part of `fsrs6-v1`                                                                     |

---

## 3. The memory model

FSRS tracks three quantities per item per student:

| Symbol | Name           | Stored?           | Meaning                                                                                    |
| ------ | -------------- | ----------------- | ------------------------------------------------------------------------------------------ |
| **D**  | Difficulty     | yes               | How inherently hard this item is _for this student_, 1 (easy) … 10 (hard). Moves slowly.   |
| **S**  | Stability      | yes               | The number of days for recall probability to fall from 100% to **90%**. Drives scheduling. |
| **R**  | Retrievability | **no** — computed | Probability of recall _right now_ (or at any chosen time).                                 |

`R` is never stored. It is a function of `S` and the time since the last review, so it can be evaluated at any date. That property is the whole reason exam mode is cheap.

---

## 4. FSRS-6 — the complete formulas

Symbols: `t` = days since last review (fractional), `G` ∈ {1,2,3,4}, `w0…w20` = the 21 model parameters (table in §4.7).

### 4.1 Forgetting curve and intervals

```
decay  = −w20
factor = 0.9^(1/decay) − 1                       (= 0.98034649 with the default w20 = 0.1542)

R(t, S) = (1 + factor · t / S) ^ decay           R(0, S) = 1 ,  R(S, S) = 0.9  by construction

I(r, S) = S / factor · ( r^(1/decay) − 1 )       interval (days) at which R falls to r
         → I(0.9, S) = S
```

We schedule at `request_retention = 0.9`, so `interval ≈ S`. The scheduled interval is `clamp(round(S · m), 1, 365)` where `m = (r^(1/decay) − 1) / factor` (= 1 at r = 0.9).

**Why `R(S,S) = 0.9` matters for us.** It gives a closed form for exam mode: at the default target of 0.9, an item is safe on exam day **if and only if its stability is at least the number of days between its last review and the exam** ([07](07-exam-mode.md) §2).

### 4.2 First review of an item

```
S0(G) = max(w[G−1], 0.1)                          G=1..4 → w0, w1, w2, w3
D0(G) = w4 − e^{w5·(G−1)} + 1                     then clamp to [1, 10]
```

| First grade | S0 (days) | D0                         | Interval after first review* |
| ----------- | --------- | -------------------------- | ---------------------------- |
| Again       | 0.212     | 6.413                      | 1 day                        |
| Hard        | 1.293     | 5.112                      | 2 days                       |
| Good        | 2.307     | 2.118                      | 3 days                       |
| Easy        | 8.296     | 1.000 (raw −4.77, clamped) | 8 days                       |

\* after the interval-ordering rule in §5.4 (the rounded interval for Good is 2; the rule lifts it to 3).

### 4.3 Difficulty update (every later review)

```
ΔD     = −w6 · (G − 3)                            Again +, Hard +, Good 0, Easy −
D'     = D + ΔD · (10 − D) / 9                    linear damping: harder to push a very hard item harder
D_next = clamp( w7 · D0_raw(4) + (1 − w7) · D' , 1, 10 )      mean reversion toward Easy's first difficulty
```

`D0_raw(4)` is the **unclamped** value of `D0(4)` (≈ −4.77 with defaults). `ts-fsrs` uses the unclamped value; so must we, or parity tests (§9) fail in the third decimal. With `w7 = 0.001` the reversion is tiny.

### 4.4 Stability after a successful recall (G ≥ 2)

```
S'_r = S · ( 1 + e^{w8} · (11 − D) · S^{−w9} · ( e^{w10·(1 − R)} − 1 ) · h · b )
        h = w15 if G = Hard, else 1       (Hard penalty, <1)
        b = w16 if G = Easy, else 1       (Easy bonus, >1)
        clamp result to [0.001, 36500]
```

Read the factors left to right:

| Factor              | Effect                                                                                                                                           |
| ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| `e^{w8}`            | global growth scale                                                                                                                              |
| `(11 − D)`          | easier items (low D) gain more stability                                                                                                         |
| `S^{−w9}`           | **saturation**: the larger S already is, the smaller the relative gain                                                                           |
| `e^{w10·(1−R)} − 1` | **spacing effect**: the lower R was at review time, the bigger the gain. At R = 1 this is 0 — reviewing something you just reviewed adds nothing |
| `h`, `b`            | grade modifiers                                                                                                                                  |

### 4.5 Stability after a lapse (G = 1)

```
S'_f = w11 · D^{−w12} · ( (S + 1)^{w13} − 1 ) · e^{w14·(1 − R)}
S'   = min( S'_f , S )                             (short-term disabled: a lapse never increases S)
       clamp to [0.001, 36500]
```

Lapses keep a fraction of old stability (larger S before ⇒ larger S' after), dampened by difficulty.

### 4.6 Same-day reviews (not used)

FSRS-6 has a separate stability update for reviews at `t = 0` (`S' = S · e^{w17·(G−3+w18)} · S^{−w19}`) that supports learning steps in minutes. We run with `enable_short_term = false`: our unit of scheduling is the day and a failed item returns the next day ([11](11-decisions.md) D-07). If a same-day repeat does happen (e.g. a duel answer followed by a solo answer), `R ≈ 1`, the growth term `(e^{w10·(1−R)} − 1) ≈ 0`, and stability is unchanged — the right behaviour without special casing.

### 4.7 Parameters (`fsrs6-v1` uses the library defaults)

| Index | Default | Role                                |
| ----- | ------- | ----------------------------------- |
| w0    | 0.2120  | S0 for Again                        |
| w1    | 1.2931  | S0 for Hard                         |
| w2    | 2.3065  | S0 for Good                         |
| w3    | 8.2956  | S0 for Easy                         |
| w4    | 6.4133  | D0 offset                           |
| w5    | 0.8334  | D0 grade slope                      |
| w6    | 3.0194  | difficulty change per grade step    |
| w7    | 0.0010  | difficulty mean-reversion weight    |
| w8    | 1.8722  | recall growth scale (exponent)      |
| w9    | 0.1666  | recall growth saturation in S       |
| w10   | 0.7960  | recall growth dependence on (1 − R) |
| w11   | 1.4835  | lapse scale                         |
| w12   | 0.0614  | lapse dependence on D               |
| w13   | 0.2629  | lapse dependence on S               |
| w14   | 1.6483  | lapse dependence on (1 − R)         |
| w15   | 0.6014  | Hard multiplier                     |
| w16   | 1.8729  | Easy multiplier                     |
| w17   | 0.5425  | short-term (unused)                 |
| w18   | 0.0912  | short-term (unused)                 |
| w19   | 0.0658  | short-term (unused)                 |
| w20   | 0.1542  | forgetting-curve decay              |

Source: `default_w` in `ts-fsrs@5.4.2`. **Do not retype these.** Import `default_w` and pin the package to an exact version ([§8](#8-versioning-and-upgrades)).

---

## 5. The adapter — how we wrap `ts-fsrs`

### 5.1 Why not `fsrs().next(card, now, grade)`

The library's high-level API works on a `Card` with a four-value state machine (New / Learning / Review / Relearning) and, by default, minute-level learning steps. Two details make it a poor fit for a pure, replayable scheduler:

1. **It measures elapsed time in UTC calendar days, not 24-hour periods.** `dateDiffInDays` truncates both timestamps to UTC midnight. Verified: a review at 22:00 IST followed by one at 06:00 IST the next morning (8 hours later) gives `elapsed_days = 1`. For a student in IST the day boundary silently sits at 05:30 local time.
2. **State-machine fields** (`learning_steps`, `elapsed_days`, `state`) leak into stored state and must be kept consistent for no benefit.

`FSRSAlgorithm` — exported by the same package — exposes the pure maths: `next_state(memory, t, grade, r?)`, `forgetting_curve(w, t, S)`, `init_stability`, `init_difficulty`, `next_interval`. The adapter calls these with a **fractional `t`** and keeps its own small state.

**Parity check.** With review times aligned to UTC midnight (so both paths see the same integer `t`), the primitives path plus the ordering rule of §5.4 and `fsrs({ enable_short_term: false, enable_fuzz: false })` produce **identical** `S`, `D` and scheduled intervals. Verified over 500 random 10-review sequences (5 000 reviews, random grades, reviews made early, on time and late): maximum difference 0 in stability, 0 in difficulty, 0 interval mismatches. A permanent test repeats this ([§9](#9-tests)); if a `ts-fsrs` upgrade breaks parity it fails loudly.

### 5.2 `next()` — step by step

```mermaid
flowchart TD
  A["next(state, grade, now)"] --> B{"state.last_review_at null?"}
  B -- yes --> C["t = 0<br/>for each G: memory[G] = next_state(null, 0, G)"]
  B -- no --> D["t = max(0, (now − last_review_at) / 1 day)<br/>r = forgetting_curve(w, t, S)<br/>for each G: memory[G] = next_state({D,S}, t, G, r)"]
  C --> E["for each G: interval[G] = next_interval(memory[G].S, t)"]
  D --> E
  E --> F["apply ordering rule:<br/>again ≤ hard ; hard ≥ again+1 ;<br/>good ≥ hard+1 ; easy ≥ good+1"]
  F --> G["pick grade → {D, S, interval}"]
  G --> H["new state:<br/>last_review_at = now<br/>due_at = now + interval days<br/>reps + 1 ; lapses + 1 if grade = Again and not first"]
```

All four grades are computed every time (microseconds) because the ordering rule in §5.4 needs the intervals of the other grades.

### 5.3 `retrievability()`

```ts
retrievability(state, at) =
  state.last_review_at == null
    ? 0
    : forgetting_curve(w, max(0, daysBetween(at, state.last_review_at)), state.stability);
```

Fractional days, **not** the library's `get_retrievability()` (which floors to whole days). A never-reviewed item returns `0`; callers that need "unknown" check `last_review_at` themselves.

### 5.4 Interval ordering rule

`ts-fsrs`'s long-term scheduler guarantees that, for the same card, the four grade outcomes have strictly increasing intervals:

```
again' = min(again, hard)
hard'  = max(hard,  again' + 1)
good'  = max(good,  hard'  + 1)
easy'  = max(easy,  good'  + 1)
```

Without it, a first review would give _Again_ = 1 day, _Hard_ = 1 day (S = 1.29 rounds to 1), _Good_ = 2, _Easy_ = 8 — _Again_ and _Hard_ collapse into the same day. With it: 1, 2, 3, 8. The rule makes the grade buttons mean something at the day granularity we schedule at, and it is what the parity test compares against. We copy it. (The 365-day cap is applied _before_ the rule, exactly as in the library, so at extreme stability _Good_ and _Easy_ can land a few days past 365. Irrelevant at semester scale, but the property tests allow for it.)

### 5.5 Dates and "due"

- `due_at = now + interval days` exactly (24 h blocks), stored as `timestamptz` and mirrored into `card_state.due_at`.
- **"Due today"** in the queue means `due_at < end of the student's local day`, not `due_at ≤ now` ([06](06-queue-ranker.md) §2). A card reviewed at 21:00 with a 1-day interval is due at 21:00 tomorrow but belongs to tomorrow's whole session.
- The scheduler itself is time-zone-free. Time zones appear only in `packages/revision`.

### 5.6 Configuration that defines `fsrs6-v1`

```ts
const FSRS6_V1 = {
  w: default_w, // ts-fsrs@5.4.2, 21 parameters
  request_retention: 0.9,
  maximum_interval: 365, // days; semester-scale product
  enable_fuzz: false,
  enable_short_term: false,
};
```

Changing **any** of these is a new scheduler version (`fsrs6-v2`) and requires rebuilding `card_state` from `review_log` ([03](03-data-model.md) §6).

---

## 6. Worked examples (real numbers)

### 6.1 One card's life

Card reviewed on its due day each time (so `t` = scheduled interval), grades: **Good, Good, Good, Again, Good**. First review at day 0, 09:00.

| Day | Grade      | R just before | D after   | S after (days) | Next interval |
| --- | ---------- | ------------- | --------- | -------------- | ------------- |
| 0   | Good (new) | —             | 2.118     | 2.307          | **3**         |
| 3   | Good       | 0.881         | 2.111     | 13.827         | **14**        |
| 17  | Good       | 0.899         | 2.104     | 56.957         | **57**        |
| 74  | **Again**  | 0.900         | **7.390** | **3.188**      | **3**         |
| 77  | Good       | 0.904         | 7.378     | 8.081          | **8**         |

What to notice:

- **Intervals compound** (3 → 14 → 57) while the item is easy. The lapse on day 74 cuts stability from 57 to 3.2 days — about 5.6% of its old value — and difficulty jumps from 2.1 to 7.4. After one miss the card is "hard and fragile": one success later (day 77) stability is only 8.1 days, against 57 before the lapse.
- `R` just before each review hovers near 0.9 because we review on the due date. That is the design point.
- The explainer's example (`revision-engine-explained.md` §5) used illustrative numbers (`D = 5.0`, `S = 3.2` after a first _Good_). The real FSRS-6 values are `D = 2.118`, `S = 2.307`. Its qualitative lessons stand; its numbers must not be copied into tests.

### 6.2 What each grade does (same card, same moment)

Card with `D = 5`, `S = 10`, reviewed at `t = 10` (`R = 0.9`):

| Grade | D after | S after | Growth | Interval |
| ----- | ------- | ------- | ------ | -------- |
| Again | 8.342   | 1.392   | ×0.14  | 1        |
| Hard  | 6.666   | 23.247  | ×2.32  | 23       |
| Good  | 4.990   | 32.027  | ×3.20  | 32       |
| Easy  | 3.314   | 51.254  | ×5.13  | 51       |

### 6.3 The spacing effect, numerically

Same card, same grade (_Good_), different review timing — this is the `e^{w10·(1−R)} − 1` term at work:

| Reviewed at      | R at review | S after Good | Growth |
| ---------------- | ----------- | ------------ | ------ |
| t = 3 (early)    | 0.961       | 18.38        | ×1.84  |
| t = 10 (on time) | 0.900       | 32.03        | ×3.20  |
| t = 30 (late)    | 0.809       | 53.56        | ×5.36  |

Reviewing late (and succeeding) pays more than reviewing early, but late reviews fail more often — the schedule balances this by targeting `R ≈ 0.9`. It is also why the queue's `overdue_pressure` ([06](06-queue-ranker.md) §3.1) matters: an item sitting overdue is not just "late", it is at lower `R`.

### 6.4 A misconception on a mature card

`D = 5`, `S = 100`, student answers **Sure** and is **wrong** at its due date (`R = 0.9`) → grade _Again_:

|                                                              | Value                               |
| ------------------------------------------------------------ | ----------------------------------- |
| D after                                                      | 8.342                               |
| S after                                                      | 3.747 days                          |
| FSRS interval                                                | **4 days**                          |
| With misconception override ([05](05-review-pipeline.md) §6) | **1 day** (start of next local day) |

So the override moves this item from day +4 to day +1. For an item with small stability FSRS already says 1 day and the override changes nothing — the override is a guarantee, not a frequent intervention.

### 6.5 The forgetting curve is flatter than the explainer showed

`S = 10`:

| t (days)                              | 0     | 1     | 5     | 10    | 20    | 40    | 80    | 160   |
| ------------------------------------- | ----- | ----- | ----- | ----- | ----- | ----- | ----- | ----- |
| **FSRS-6 R** (this spec)              | 1.000 | 0.986 | 0.940 | 0.900 | 0.846 | 0.782 | 0.715 | 0.648 |
| Old FSRS-4 `(1 + t/9S)⁻¹` (explainer) | 1.000 | 0.989 | 0.947 | 0.900 | 0.818 | 0.692 | 0.529 | 0.360 |

The two agree at `t = S` and diverge in the tail: FSRS-6's trainable decay (`w20 = 0.1542`) gives a heavy tail. Consequences are quantified in [07](07-exam-mode.md) §3.

---

## 7. SM-2 behind the same interface

SM-2 exists so [09](09-evaluation.md) can replay one log through both schedulers. It is implemented to be faithful to the 1987 algorithm, not "improved".

### 7.1 State and update

State: `{ reps, interval, ease }`, `ease` starts at 2.5.

Grade → SM-2 quality: **Again → q=1, Hard → q=3, Good → q=4, Easy → q=5.**

```
if q < 3:                       reps = 0 ; interval = 1 ; ease unchanged
else:
    reps += 1
    interval = 1                         if reps = 1
             = 6                         if reps = 2
             = round(interval · ease)    if reps ≥ 3
    ease = max(1.3, ease + 0.1 − (5 − q) · (0.08 + (5 − q) · 0.02))
```

Ease deltas: q=3 → −0.14, q=4 → 0, q=5 → +0.10.

### 7.2 Retrievability proxy

SM-2 outputs an interval, not a probability. To score it against recall outcomes we treat the interval as "the time at which recall is 90%" — the same convention FSRS's `S` has:

```
R_sm2(t) = 0.9 ^ ( t / interval )
```

This is an assumption of our evaluation, stated in the write-up. Exam mode runs on FSRS only; with SM-2 active it falls back to this proxy and the UI marks forecasts "approximate".

### 7.3 Example

Grades Good, Good, Good, Again, Good:

| Step  | reps | interval | ease |
| ----- | ---- | -------- | ---- |
| Good  | 1    | 1        | 2.50 |
| Good  | 2    | 6        | 2.50 |
| Good  | 3    | 15       | 2.50 |
| Again | 0    | 1        | 2.50 |
| Good  | 1    | 1        | 2.50 |

(Good ⇒ q=4 ⇒ ease unchanged. Same grades under FSRS-6: 3 → 14 → 57 → 3 → 8 days. SM-2 is far more conservative early and ignores per-item difficulty.)

### 7.4 Known limits (and why they are the point)

One `ease` conflates "hard item" with "currently well known"; no personal forgetting-rate; no `R(t)` — hence the proxy. These are exactly what the evaluation measures.

---

## 8. Versioning and upgrades

| Version id       | Definition                           | Used from                                             |
| ---------------- | ------------------------------------ | ----------------------------------------------------- |
| `placeholder-v0` | Everything due in 1 day; `R = 0.9^t` | Phase 1                                               |
| `fsrs6-v1`       | §5.6                                 | Phase 2 (becomes the default scheduler)               |
| `sm2-v1`         | §7                                   | Phase 2 (evaluation only; selectable per user in dev) |

- A `Scheduler` registry maps `version → implementation`. `card_state.scheduler_version` and every `review_log.scheduler_version` use these ids.
- **Pin `ts-fsrs` to an exact version** (`"ts-fsrs": "5.4.2"`, no caret). A newer 6.0.0 beta line exists; do not adopt it without a parity run.
- **Upgrading** = new version id → `rebuildCardState(user)` for all users → switch default. Old `review_log` rows keep their old `scheduler_version`, which is exactly what you want for the audit trail.
- Replay (evaluation) never calls "the current scheduler"; it takes a version from the registry explicitly.

---

## 9. Tests

All run in Vitest, no DB.

**Golden tests** (pinned to `ts-fsrs@5.4.2` + default `w`; regenerate deliberately when either changes):

- §4.2 first-review table; §6.1 card-life table; §6.2 grade table; §6.3 spacing table; §6.4 lapse; §7.3 SM-2 table.

**Parity test:** the adapter vs `fsrs({ enable_short_term: false, enable_fuzz: false })` over a seeded set of random review sequences (≥ 500 sequences of 10 reviews; early, on-time and late; UTC-midnight-aligned) — exact equality of `S`, `D` and interval, tolerance 1e-9 for float noise.

**Property tests** (fast-check, ≥ 1000 cases each):

| Property                                                                                                                                                                                                                              |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `R(0, S) = 1`; `R(S, S) = 0.9` (±1e-6); `R` strictly decreasing in `t`; `R ∈ (0, 1]`                                                                                                                                                  |
| After any success (G ≥ 2): `S' ≥ S` (within 1e-7, see note below)                                                                                                                                                                     |
| After _Again_: `S' ≤ S` (within 1e-7) and `S' ≥ 0.001`                                                                                                                                                                                |
| For the same state and `t`: `S'(Easy) ≥ S'(Good) ≥ S'(Hard) ≥ S'(Again)`                                                                                                                                                              |
| `D' ∈ [1, 10]` always; _Easy_ never increases `D`; _Again_/_Hard_ satisfy `D' ≥ D − 0.02` (mean reversion can shave ≈0.015 at the ceiling `D = 10`)                                                                                   |
| Intervals strictly increase with grade (after the ordering rule); every interval ≥ 1 and ≤ 368 (the 365-day cap is applied _before_ the rule, as in the library, so at extreme stability _Good_ / _Easy_ can exceed it by a few days) |
| `retrievability(next(s, g, t).state, t) = 1` (just reviewed)                                                                                                                                                                          |
| Determinism: `next(s,g,t)` deep-equals `next(s,g,t)`; inputs unchanged (`deepFreeze`)                                                                                                                                                 |
| At `t = 0` any success leaves `S` unchanged (`R = 1` ⇒ growth term is exactly 0; within 1e-7)                                                                                                                                         |
| Reviewing earlier never yields larger `S'` than reviewing later, same grade, success (spacing effect monotone)                                                                                                                        |
| SM-2: `ease ≥ 1.3`; `q < 3` ⇒ `reps = 0`, `interval = 1`                                                                                                                                                                              |

**Tolerance note.** `ts-fsrs` rounds stability and difficulty to 8 decimal places, so exact `≥` / `≤` comparisons fail by ~1e-9 on unchanged values. Compare with a 1e-7 relative tolerance. These properties were checked over 20 000 random `(D, S, t)` states against the prototype adapter before being written down; with the tolerance and the interval bound above, none failed.

**Purity test:** run the whole property suite under `vi.useFakeTimers()` with a throwing `Math.random`; any hidden clock or RNG use fails it.

---

## 10. Future (not in scope, recorded so it isn't lost)

- **Parameter fitting.** FSRS parameters can be trained from review histories. With cohort data from Phase 3 onward, [09](09-evaluation.md) E3 compares default vs fitted `w`. Adopting fitted parameters would be `fsrs6-v2` plus a rebuild.
- **Per-user parameters.** Needs on the order of 1,000+ reviews per user; unrealistic inside the MVP cohort.
- **Item-type-specific parameters** (MCQ vs short answer) — only if evaluation shows a systematic gap.
