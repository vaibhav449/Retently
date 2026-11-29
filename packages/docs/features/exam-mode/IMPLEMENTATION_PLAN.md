# IMPLEMENTATION_PLAN — Exam mode: exam date, exam-aware queue, forecast

> **Feature:** revision engine, Phase 3, pick #4 · **Owner:** Vaibhav · **Written:** 2026-11-19
>
> **Base:** the queue ranker (pick #2), which is **built but uncommitted** on `feat/queue-ranker` in the main checkout. Commit it first, then create `feat/exam-mode` from that commit (EM-1, §13 Q1). This work does not depend on background generation (`feat/background-generation`), but both edit `packages/contracts` fixtures (R6).
>
> **Brief:** [REQUIREMENTS.md](REQUIREMENTS.md)
>
> **Spec:**
>
> - [07-exam-mode.md](../../revision-engine/07-exam-mode.md): formulas, worked tables, API, edge cases.
> - [06-queue-ranker.md](../../revision-engine/06-queue-ranker.md) §2, §3.2, §6, §10.
> - [03-data-model.md](../../revision-engine/03-data-model.md) §2.3.
> - Decisions D-04, D-05, D-20, D-22, D-46–D-52 in [11-decisions.md](../../revision-engine/11-decisions.md).
>
> **Shape of the change:**
>
> - A new `packages/revision/src/exam/` module.
> - The ranker's `exam: 0` replaced, plus an exam-due pool.
> - An `exams` table and its migration.
> - Exam contracts, including the queue ranker's pending `reason`/`backlog` fields (QD-13).
> - Five API routes, three screens, tests and docs.
>
> **This needs one migration and one contract change, both requiring Anurag's approval (§13 Q2). No new third-party dependency.**

## How to read this plan

- §1–§7 are the reference. §8 is the work, one subtask at a time. §9 maps each acceptance criterion to its test.
- Every choice in §6 (EM-n) is a **recommendation**. It is confirmed at the start of the subtask that first needs it, then logged as D-53 onwards (the queue ranker used D-46–D-52).
- `docs/` is gitignored local notes: edit it, but never stage it. That covers this plan, the brief, `packages/docs/revision-engine/` and `11-decisions.md`. So "record in 11-decisions.md" happens locally, and the PR description carries the same flags. The versioned docs are in `packages/docs/`.

---

## 1. Requirements and acceptance

### 1.1 Requirements (IDs follow the brief's sections)

| ID    | Requirement                                                                                                                                                                                                                                             |
| ----- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| ER1.1 | Add an `exams` table (03 §2.3):<br>• id, user, local `exam_date`, scope, `target_retention` (0.8–0.97, default 0.9), `created_at`<br>• an index on (user, exam_date)<br>• deleting a user deletes their exams                                           |
| ER1.2 | **Scope = topic keys**, the same keys the ranker uses, not 03's `uuid[]` of topic ids. The API checks that the scope is non-empty and that the user can read every key. Logged in 11-decisions and flagged in the PR.                                   |
| ER1.3 | Several exams at once. An item covered by several takes the maximum term. Past exams are inactive and hidden by default; their history stays.                                                                                                           |
| ER1.4 | `exam_at` = start of `exam_date` in the user's time zone. "Today or later" is checked in that zone.                                                                                                                                                     |
| ER2.1 | Endpoints: `POST`/`GET /api/exams` (active first), `PATCH`/`DELETE /api/exams/:id`, `GET /api/exams/:id/forecast` → `ExamForecast` (07 §6) with `status`, `assumptions` and the sentence-template inputs. All owner-checked; someone else's exam → 404. |
| ER2.2 | Zod shapes and fixtures for every payload, with a fixture per forecast status, land in `packages/contracts` **first**.                                                                                                                                  |
| ER2.3 | Auth and age gate exactly as on the review routes.                                                                                                                                                                                                      |
| ER3.1 | `R_exam` depends only on S, the last review and `exam_at`. It is 0 for a never-reviewed item and does not drift (D-04).                                                                                                                                 |
| ER3.2 | The exam term (07 §4.1) replaces `exam: 0`:<br>• `ramp = exp(-days/τ)` × `(scopeShare + (1−scopeShare) · shortfall_norm)`<br>• 0 outside the scope or after the exam<br>• the maximum over active exams<br>• constants from config                      |
| ER3.3 | Exam-due pool (07 §4.2): in scope, exam in the future, not already due, `R(now) < target`. It joins the old pool and is ranked normally.                                                                                                                |
| ER3.4 | Never-reviewed in-scope items get the largest term and come **ahead of out-of-scope new items**. The 25 % new-item cap still applies.                                                                                                                   |
| ER3.5 | The persisted session records the exam ids and each entry's exam feature. An exam created or changed mid-day takes effect in the next session or on "study more".                                                                                       |
| ER3.6 | The exam "why" line is used when the exam term contributes the most.                                                                                                                                                                                    |
| ER4.1 | A pure simulation on cloned states:<br>• reviews before new items, lowest R first<br>• one review per item per day, at midday<br>• every review graded Good<br>• study days up to the day before the exam                                               |
| ER4.2 | Required capacity by binary search (verified: C−1 fails, C passes).<br>• recommended = ⌈required × (1 + λ)⌉, where λ = the Again rate over the last 200 solo reviews (0.15 with fewer than 30)<br>• minutes per day from the ranker's average cost      |
| ER4.3 | The report contains:<br>• an if-nothing-more block with a 10-bucket histogram<br>• a plan block<br>• the current pace<br>• a status of `on_track`, `tight`, `behind`, `infeasible`, `exam_passed` or `no_items`                                         |
| ER4.4 | The edge cases of 07 §8: exam today or tomorrow, empty scope, retired items, SM-2 (`approximate`), mixed scheduler versions, past exam.                                                                                                                 |
| ER4.5 | Computed on demand and cached for 10 minutes, keyed by exam, local date, target and a state hash.                                                                                                                                                       |
| ER5.1 | Setup screen: pick a date, the notes the exam covers and the target. Editing the target shows the trade-off in plain words.                                                                                                                             |
| ER5.2 | Forecast view:<br>• the headline sentence (07 §7)<br>• the histogram now vs with the plan<br>• the daily plan as bars<br>• the assumptions as a footnote                                                                                                |
| ER5.3 | Exams list with days left, edit, and delete with an in-page confirmation. Linked from the review screen's "done for today" state and from the app navigation.                                                                                           |
| ER5.4 | The review screen shows the exam "why" line. The D-14 flow (confidence before options) and the D-35 rule (the first question waits for hydration) are untouched.                                                                                        |

### 1.2 Acceptance criteria

| ID   | Criterion                                                                                                                                                                                                                                                     |
| ---- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| EA1  | **Closed form** (property, tolerance 1e-9): `R(t,S) ≥ T` ⟺ `S ≥ t/m(T)`; at T = 0.9, `S ≥ t`.                                                                                                                                                                 |
| EA2  | **Goldens**: the 07 §3.1 and §3.4 tables reproduce, including `exam_term`.                                                                                                                                                                                    |
| EA3  | **Properties**:<br>• `R_exam` is unchanged by time passing with no review<br>• a review before the exam never lowers it<br>• `exam_term` is 0 out of scope, non-decreasing as the exam nears, and ≤ 1                                                         |
| EA4  | **Plan**:<br>• deterministic<br>• unlimited capacity maximises at-target<br>• C−1 fails and C passes<br>• inputs are not mutated<br>• `daysLeft = 0` is handled                                                                                               |
| EA5  | **Contract**: every `ExamForecast` fixture validates; each status rule produces the right template inputs.                                                                                                                                                    |
| EA6  | **Integration**:<br>• an exam changes the next session's exam features, visible in the persisted plan<br>• an exam-due item appears only when target > 0.9<br>• a deleted note or retired item drops out of scope and forecast<br>• another user's exam → 404 |
| EA7  | **API**:<br>• validation errors for a past date, an empty or unreadable scope, and a target out of range<br>• auth and age gate                                                                                                                               |
| EA8  | **Playwright**:<br>• set up an exam → forecast with the status sentence and daily plan<br>• edit the target → the forecast changes                                                                                                                            |
| EA9  | The ranker golden test (B C A E F D) passes **unchanged**.                                                                                                                                                                                                    |
| EA10 | `npm run check` is green.                                                                                                                                                                                                                                     |

### 1.3 Out of scope

- Dashboard panel 4 and the analytics endpoints (Anurag's).
- Per-topic importance weights.
- Essay-style exam modelling.
- Monte Carlo forecasts.
- Cloze and short-answer items.
- Topic tagging (Anurag's; the key scheme accepts it later).
- Tuning the weights.
- Exam notifications or reminders.

---

## 2. Where the code is today (verified)

| Area                                                               | Fact                                                                                                                                                                                                                                                                                                                             | Consequence                                                                                                                                                              |
| ------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Base                                                               | The queue ranker (`packages/revision/src/queue/*`, the session routes, the review-screen changes) is uncommitted on `feat/queue-ranker`; `HEAD` = `master` @ `6e8e5d7`. QD-13 (contract) and QA7 (performance) are still open.                                                                                                   | Exam mode edits those files, so commit the ranker first (EM-1).                                                                                                          |
| [features.ts](../../../revision/src/queue/features.ts)             | `exam: 0` is hard-coded in `extractFeatures`. `FeatureContext` has no exams. The topic key is **`src:<source_id>`**: the brief's `source:<id>` is a typo.                                                                                                                                                                        | Add `exams` to the context (default `[]`), so existing tests and the golden are untouched.                                                                               |
| [config.ts](../../../revision/src/config.ts)                       | `weights.exam = 2.0`, `exam: { tauDays: 10, scopeShare: 0.5 }`, `servedTypes: ["mcq"]`, `newPoolLimit: 200`.                                                                                                                                                                                                                     | The constants stay in config; add the exam limits there (§4.2).                                                                                                          |
| [load.ts](../../../revision/src/queue/load.ts)                     | `loadPools` returns `seen` (every live, readable card of any type), `old` (servable, not pending, `isDueToday`) and `fresh`. `fresh` is sorted newest source first and **cut to 200 before ranking**.                                                                                                                            | Two changes:<br>• exam-due needs the servable, not-pending, not-due seen cards<br>• the 200 cap could drop in-scope new items, so order them first before the cut (EM-9) |
| [plan.ts](../../../revision/src/queue/plan.ts)                     | `planEntrySchema` is internal JSON with `features.exam`. `planMeta` writes `exam_ids: []`; extension records hold `{at, N, added, backlog}`.                                                                                                                                                                                     | Add optional entry fields `exam_due` and `exam_ref`; fill `exam_ids`.                                                                                                    |
| [session.ts](../../../revision/src/queue/session.ts) `entryStates` | A seen entry is _open_ only while its effective due date is before the cutoff, otherwise _skipped_.                                                                                                                                                                                                                              | **An exam-due entry is by definition not due today, so it would be skipped the moment it is planned.** It needs an `exam_due` exception (EM-10).                         |
| [explain.ts](../../../revision/src/queue/explain.ts)               | Exam message: "This is on your upcoming exam." There are no days and no R.                                                                                                                                                                                                                                                       | Needs `examDays` and `rExam` in `ReasonContext`.                                                                                                                         |
| Review contract ([review.ts](../../../contracts/src/review.ts))    | The `ok` variant has no `reason`, so the screen shows a category-only line (D-51, QD-13 pending). `reviewSessionViewSchema.exam_ids` exists.                                                                                                                                                                                     | **The exam "why" line can't reach the screen without QD-13's `reason`.** Fold it into this contract PR (EM-3).                                                           |
| Scheduler ([fsrs.ts](../../../scheduler/src/fsrs.ts))              | `retrievability(state, at)` accepts any time. The FSRS-6 curve comes from ts-fsrs `default_w`, but no `m(T)` is exported. `createDefaultRegistry()` = placeholder-v0 + fsrs6-v1, so **sm2-v1 isn't registered in production**.                                                                                                   | Export `intervalModifier(T)` from `packages/scheduler` (EM-6). The SM-2 case is tested with an injected registry.                                                        |
| Hand-check of the spec numbers (decay 0.1542, factor 0.9805)       | R(20, 25) = 0.9146; R(20, 6) = 0.7995; X in §3.4 = 0.9633 with term 0.303.                                                                                                                                                                                                                                                       | The goldens reproduce with `fsrs6V1`.                                                                                                                                    |
| [schema.prisma](../../../db/prisma/schema.prisma)                  | There is no `Exam` model; the header says "exams → Phase 3". `users.id` is **text** (Better Auth), not uuid. Deleting a note cascades source → chunks → items → card_state.                                                                                                                                                      | `exams.user_id text`. A deleted note leaves a dead key in the scope, which is ignored (E8).                                                                              |
| 03 §2.3                                                            | `target_retention real`.                                                                                                                                                                                                                                                                                                         | **float4 stores 0.9 as 0.8999999762**, which breaks `R ≥ T` checks and shows "89.99999 %". Use `double precision` (EM-5).                                                |
| Age gate                                                           | Enforced **only at signup** (`dobSchema`, `MINIMUM_AGE = 18`). The review routes check only `getSession()` (401).                                                                                                                                                                                                                | "Exactly as on the review routes" = 401 without a session; no per-route age check (EM-14).                                                                               |
| Web                                                                | Session routes use `sessionDeps(request)`, which gives `reviewClock`, the cached medians and `createDefaultRegistry`. The UI has `button`, `card`, `input` and `label` only. Navigation is the links on [app/page.tsx](../../../../apps/web/app/page.tsx), which is Anurag's shell. `/review` "Done for today" has "Study more". | The exam routes reuse `sessionDeps`. Native date, checkbox and range inputs, and CSS bars (no new dependencies). One nav link in Anurag's file, flagged in the PR.       |
| 07 §8 vs §4.1                                                      | §4.1 counts an exam only while `exam_at > now`; `exam_at` = **start** of the exam day. §8 says "exam today … ramp near 1".                                                                                                                                                                                                       | **Contradiction:** on the exam day `exam_at ≤ now`, so the term is 0. Resolved in EM-7 (§13 Q3).                                                                         |
| 07 §6 vs the brief                                                 | §6 clamps the target to [0.8, 0.97]; the brief wants a validation error. §6's `ExamForecast` has no with-plan histogram, but the screen needs "now vs with plan".                                                                                                                                                                | The brief governs (400). Add `plan.histogram` (EM-4).                                                                                                                    |

---

## 3. Architecture and data flow

### 3.1 Module layout

```
packages/scheduler/src/fsrs.ts      + intervalModifier(T)                  m(T), from the same default_w
packages/revision/src/
  time.ts                           + startOfLocalDay, startOfLocalDate, localDayStarts
  config.ts                         + DEFAULT_EXAM (limits, λ window, cache TTL)
  exam/                             (new)
    recall.ts        pure   rExam, shortfallNorm, requiredStability
    term.ts          pure   ramp, examTermFor → { term, examId, rExam } | null
    simulate.ts      pure   simulatePlan
    forecast.ts      pure   requiredCapacity, lapseRate, buildForecast (status, headline, histograms, assumptions)
    validate.ts      pure   parseTopicKey, validateExamInput (date window, target, scope shape)
    exams.ts         IO     createExam, listExams, updateExam, deleteExam, examScopeOptions, activeExams
    load.ts          IO     loadForecastInput
    cache.ts         pure*  createForecastCache (TTL + max entries; clock injected)
    forecast-io.ts   IO     forecastFor(userId, examId, deps)
  queue/
    features.ts      + ctx.exams → exam term
    load.ts          + active exams, notDue list, in-scope-first new pool
    plan.ts          + exam-due union, entry.exam_due / exam_ref, meta.exam_ids
    session.ts       + exam_due entries stay open; extension unions exam ids; reason for next
    explain.ts       + exam message with days and R
```

### 3.2 Queue build with exams (inside the existing session lock)

```
getOrCreateSession ─▶ loadPools(db, user, {now, cutoff})
                        ├─ (parallel, +1 query) exams where user and exam_date ≥ today → ActiveExam[] (exam_at > now)
                        ├─ seen, old (due ∪ open misconception), notDue (servable, not pending, seen, not due)
                        └─ fresh: in-scope new items first, then the 06 §2 order, then cut to 200
                   ─▶ planFor (pure)
                        exams ⟶ FeatureContext.exams
                        examDue = notDue.filter(in scope of e ∧ R(now) < e.target)       empty at target 0.9
                        old'    = old ∪ examDue (dedup)
                        features: exam = max_e term_e                                     ER3.2
                        rank(old'), rankFresh(fresh) = in-scope first, then byRank         ER3.4, EM-9
                        select → trim → interleave (unchanged)
                        entries + exam_due / exam_ref; meta.exam_ids = active ids
```

### 3.3 Forecast

```
GET /api/exams/:id/forecast ─▶ forecastFor(user, examId, deps)
   loadForecastInput: exam (owner, else 404); timezone and budget; in-scope items (readable, live, servable)
                      with card_state; last 200 solo grades; recent types and medians → avgCost → slots
   key = sha256(examId, localDate, target, exam_date, scope, item states, slots, λ, avgCost)
   cache hit (< 10 min) → stored forecast
   else buildForecast (pure):
       daysLeft = exam_date − today (local calendar days)
       if_nothing_more: R_exam from the states as they are; histogram
       daysLeft = 0 → no plan (EM-7)
       required = requiredCapacity(...)  — binary search over [0, N], verified C−1 fails
       infeasible → best = simulate(capacity = N)
       plan = simulate(required) → per_day, at_target, mean, histogram
       pace = simulate(slots)
       λ, recommended, minutes; status; headline inputs; assumptions; approximate
```

### 3.4 The pure pipeline of `simulatePlan` (07 §5.1)

For each local study day `d ∈ [0, daysLeft)`:

1. `at` = max(now, the day's local noon) on day 0; the local noon after that.
2. The due list: seen items whose due date is before the end of the day, sorted by R(at) ascending, then item id.
3. The new list: unseen items in a fixed order.
4. Choose the first `capacity` items of due + new and apply `next(Good, at)` through each item's own scheduler; an unseen item uses `registry.active`.
5. Record the count for the day.

At the end, R_exam is computed at `exam_at` for every item.

Inputs are only read: states are replaced, never mutated, and due dates are pre-parsed into a `number[]`.

---

## 4. Data models and interfaces

### 4.1 Migration (`packages/db`, **both approvals**)

```prisma
/// One exam the user is preparing for. Scope = topic keys ("src:<source_id>" until topics exist): a
/// deliberate deviation from 03 §2.3's topic_ids uuid[] (D-53). Checked in the API; arrays carry no FKs.
model Exam {
  id              String   @id @default(uuid()) @db.Uuid
  userId          String   @map("user_id")
  /// The exam's calendar date in the user's time zone; exam_at = the start of that local day.
  examDate        DateTime @map("exam_date") @db.Date
  topicKeys       String[] @map("topic_keys")
  /// double precision, not 03's real: float4 would read 0.9 back as 0.8999999762 (EM-5).
  targetRetention Float    @default(0.9) @map("target_retention")
  createdAt       DateTime @default(now()) @map("created_at")
  updatedAt       DateTime @default(now()) @updatedAt @map("updated_at")
  user User @relation(fields: [userId], references: [id], onDelete: Cascade)
  @@index([userId, examDate], map: "exams_user")
  @@map("exams")
}
// User gets `exams Exam[]`; the schema header line "exams → Phase 3" is removed.
```

- The migration SQL adds `CHECK (cardinality(topic_keys) > 0)` and `CHECK (target_retention BETWEEN 0.8 AND 0.97)`.
- `created_at` and `updated_at` are set from the injected clock when written (like `review_sessions`, QD-5).
- `updated_at` goes into the cache key, so a PATCH can never serve a stale forecast.

### 4.2 Config (`DEFAULT_EXAM` in `config.ts`)

```ts
export interface ExamConfig {
  targetBounds: readonly [number, number]; // [0.8, 0.97]
  defaultTarget: number; // 0.9
  maxDaysAhead: number; // 365 (EM-12)
  maxUpcomingExams: number; // 10  (EM-12)
  maxScopeKeys: number; // 200
  assumedGrade: Grade; // 3 (Good)
  middayHours: number; // 12
  lapseWindow: number; // 200
  lapseMinReviews: number; // 30
  lapsePrior: number; // 0.15
  histogramBuckets: number; // 10
  cacheTtlMs: number; // 600_000
  cacheMaxEntries: number; // 500
}
// τ and scopeShare stay in QueueConfig.exam (already there).
```

### 4.3 Contracts (`packages/contracts/src/exam.ts`, **both approvals**; fixtures first)

```ts
export const topicKeySchema = z.string().regex(/^src:[0-9a-f-]{36}$/); // widened to "topic:<uuid>" when topics land
export const localDateSchema = z.iso.date(); // "YYYY-MM-DD"

export const examInputSchema = z.strictObject({
  exam_date: localDateSchema,
  topic_keys: z.array(topicKeySchema).min(1).max(200),
  target_retention: z.number().min(0.8).max(0.97).optional(), // default 0.9
});
export const examUpdateSchema = examInputSchema.partial().refine(nonEmpty, "nothing to change");

export const examSchema = z.strictObject({
  id: z.uuid(),
  exam_date: localDateSchema,
  topic_keys: z.array(topicKeySchema),
  target_retention: z.number(),
  days_left: z.number().int(), // < 0 for a past exam
  status: z.enum(["upcoming", "today", "past"]),
  /** Scope keys with their note titles; title null when the note is gone or unreadable. */
  scope: z.array(z.strictObject({ key: topicKeySchema, title: z.string().nullable() })),
  created_at: z.iso.datetime(),
});
export const examListResponseSchema = z.strictObject({ exams: z.array(examSchema) }); // upcoming/today first; ?include_past=1

const histogramSchema = z.array(z.number().int().nonnegative()).length(10);
export const examStatusSchema = z.enum([
  "on_track",
  "tight",
  "behind",
  "infeasible",
  "exam_passed",
  "no_items",
]);
/** Everything a template needs (07 §7), so a UI renders without logic. */
export const examHeadlineSchema = z.discriminatedUnion("status", [
  z.strictObject({ status: z.literal("on_track"), n, total, target_pct, date }),
  z.strictObject({ status: z.literal("tight"), required, recommended }),
  z.strictObject({ status: z.literal("behind"), slots, n, total, target_pct, minutes }),
  z.strictObject({ status: z.literal("infeasible"), n, total, target_pct, date }),
  z.strictObject({ status: z.literal("exam_passed"), date }),
  z.strictObject({ status: z.literal("no_items") }),
]);
export const examForecastSchema = z.strictObject({
  exam: z.strictObject({ id, exam_date, days_left, target_retention, topic_keys }),
  items: z.strictObject({ total, seen, unseen }),
  if_nothing_more: z.strictObject({ at_target, mean_r_exam, histogram: histogramSchema }),
  plan: z.strictObject({
    feasible: z.boolean(),
    required_per_day: int.nullable(),
    recommended_per_day: int.nullable(),
    minutes_per_day: int.nullable(),
    per_day: z.array(int),
    at_target_with_plan: int,
    mean_r_exam_with_plan: z.number(),
    histogram: histogramSchema, // + vs 07 §6 (EM-4)
  }),
  at_current_pace: z.strictObject({ slots_per_day: int, at_target: int, mean_r_exam: z.number() }),
  status: examStatusSchema,
  headline: examHeadlineSchema,
  assumptions: z.array(z.string().min(1)),
  approximate: z.boolean(),
  scheduler_version: z.string().min(1),
  lapse_rate: z.number().min(0).max(1),
  computed_at: z.iso.datetime(),
});
/** 07 §7's sentences, plus two housekeeping ones; renderExamHeadline fills them (pure, en-GB dates). */
export const EXAM_HEADLINE_TEMPLATES: Record<ExamStatus, string>;
export function renderExamHeadline(h: ExamHeadline): string;
```

- **`review.ts` additions (QD-13, folded in):**
  - `ok` variant `reason?: { kind: "misconception"|"overdue"|"exam"|"weakness"|"coverage", message: string }`.
  - `reviewSessionViewSchema.backlog?: boolean`.
- **Fixtures:**
  - one each for the exam input, update, view and list;
  - one forecast per status, six in all;
  - a `reviewNextOkFixture` variant that carries an exam reason.

### 4.4 Engine interfaces

```ts
// recall.ts
export function rExam(card: SeenCard | null, examAt: Date, registry: SchedulerRegistry): number; // 0 if unseen
export function shortfallNorm(rExam: number, target: number): number;          // max(0, T − R)/T
export function requiredStability(tDays: number, target: number): number;     // t / m(T)

// term.ts
export interface ActiveExam { id: string; examAt: Date; target: number; scope: ReadonlySet<string> }
export function ramp(daysToExam: number, tauDays: number): number;            // exp(−d/τ)
export function examTermFor(c: Candidate, exams: readonly ActiveExam[], now: Date,
  registry: SchedulerRegistry, cfg: QueueConfig["exam"]): { term: number; examId: string; rExam: number } | null;
// max over exams with exam_at > now whose scope has c.topicKey; ties → earlier exam_at, then id

// simulate.ts
export interface SimItem { itemId: string; schedulerVersion: string | null /* null = unseen */;
  state: CardState | null; dueAt: Date | null /* effective due: min(due_at, misconception_until) */ }
export interface SimOptions { now: Date; dayStarts: readonly Date[] /* daysLeft + 1 boundaries */;
  examAt: Date; capacity: number; registry: SchedulerRegistry; grade: Grade; middayHours: number }
export interface SimResult { perDay: number[]; rExam: number[]; atTarget: (T: number) => number }
export function simulatePlan(items: readonly SimItem[], o: SimOptions): SimResult;

// forecast.ts
export function requiredCapacity(items, o, target): { capacity: number | null; best: SimResult };
export function lapseRate(grades: readonly number[], cfg: ExamConfig): number;
export interface ForecastInput { exam: StoredExam; today: string; now: Date; timeZone: string;
  items: SimItem[]; registry; slotsPerDay: number; avgCostSec: number; recentGrades: number[] }
export function buildForecast(input: ForecastInput, cfg: ExamConfig): ExamForecast;   // pure, contract-shaped

// exams.ts (IO), errors as ExamError { code: "invalid_date"|"date_too_far"|"invalid_target"|
//   "empty_scope"|"unreadable_scope"|"too_many_exams"|"not_found"; field?: string }
createExam(userId, input, deps) / listExams(userId, { includePast }, deps)
updateExam(userId, examId, patch, deps) / deleteExam(userId, examId, deps)
examScopeOptions(userId, deps) → { key, title, items }[]       // readable notes with item counts
activeExams(db, userId, now, timeZone) → ActiveExam[]
// forecast-io.ts
forecastFor(userId, examId, deps & { cache?: ForecastCache }) → ExamForecast
```

### 4.5 Plan entry and meta (internal JSON, optional fields, so stored plans still parse)

```ts
planEntrySchema += {
  exam_due: z.boolean().optional(),                                          // in the plan only via the exam-due pool
  exam_ref: z.object({ exam_id: z.uuid(), r_exam: z.number() }).optional(),  // the exam behind features.exam
};
planMetaSchema.extensions[] += { exam_ids: z.array(z.uuid()).optional() };
// meta.exam_ids = the active exams at build time; an extension sets it to the sorted union.
```

### 4.6 API (`apps/web/app/api/exams`, Vaibhav's)

| Route                         | Body / query       | 2xx                                                                                       | Errors                                                                                                                                          |
| ----------------------------- | ------------------ | ----------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| `POST /api/exams`             | `examInputSchema`  | 201 `examSchema`                                                                          | • 400 `invalid_request` (shape), `invalid_date`, `date_too_far`, `invalid_target`, `empty_scope`, `unreadable_scope`, `too_many_exams`<br>• 401 |
| `GET /api/exams`              | `?include_past=1`  | 200 `examListResponseSchema` (today, then upcoming by date, then past by date descending) | 401                                                                                                                                             |
| `PATCH /api/exams/:id`        | `examUpdateSchema` | 200 `examSchema`                                                                          | 400 (as POST, only for the fields sent), 401, 404 (missing, foreign or non-uuid id)                                                             |
| `DELETE /api/exams/:id`       | —                  | 204                                                                                       | 401, 404                                                                                                                                        |
| `GET /api/exams/:id/forecast` | —                  | 200 `examForecastSchema`                                                                  | 401, 404                                                                                                                                        |

- Every route uses `sessionDeps(request)`, so the E2E test clock moves "today", and sends `cache-control: no-store`.
- Error bodies are `{ error: code, message, field? }`, mapped by one pure `examErrorResponse()`.

### 4.7 Status and headline rules (07 §6–§7, made precise)

| Order | Condition                                                                                      | Status        | Headline inputs                                               |
| ----- | ---------------------------------------------------------------------------------------------- | ------------- | ------------------------------------------------------------- |
| 1     | exam_date < today                                                                              | `exam_passed` | date                                                          |
| 2     | total = 0                                                                                      | `no_items`    | —                                                             |
| 3     | not feasible: even C = total leaves an item below target; exam today with an item below target | `infeasible`  | n = the best at-target, total, T %, date                      |
| 4     | slots ≥ recommended                                                                            | `on_track`    | n = at-target at the current pace, total, T %, date           |
| 5     | required ≤ slots < recommended                                                                 | `tight`       | required, recommended                                         |
| 6     | slots < required                                                                               | `behind`      | slots, n = at-target at the current pace, total, T %, minutes |

- When the exam is today and every item is at target, the status is `on_track`, with `required = recommended = 0`.
- `target_pct = round(100·T)`; `minutes = ⌈recommended · avgCost / 60⌉`.

**Assumptions:**

- Always listed:
  - "every review graded Good";
  - "reviews before new questions, the weakest first";
  - "one review per question per day, at midday";
  - "no reviews on exam day";
  - "all your daily slots go to this exam";
  - "lapse allowance λ = x %".
- Listed when they apply:
  - "approximate: SM-2 proxy" or "approximate: placeholder scheduler";
  - "mixed scheduler versions".

---

## 5. Files

```
packages/scheduler/src/fsrs.ts, index.ts, fsrs.test.ts         M  intervalModifier + table test (m(0.8) = 3.316 …)
packages/db/prisma/schema.prisma                               M  Exam, User.exams, header
packages/db/prisma/migrations/2026111900xxxx_exams/            A  table, CHECKs, index
packages/contracts/src/exam.ts, exam.test.ts                   A
packages/contracts/src/review.ts                               M  reason?, backlog? (QD-13)
packages/contracts/src/index.ts, fixtures/index.ts, fixtures.test.ts  M
packages/revision/src/time.ts, time.test.ts                    M  startOfLocalDay, startOfLocalDate, localDayStarts
packages/revision/src/config.ts                                M  ExamConfig, DEFAULT_EXAM
packages/revision/src/exam/{recall,term,simulate,forecast,validate,cache}.ts + *.test.ts   A
packages/revision/src/exam/{exams,load,forecast-io}.ts + exams.int.test.ts, forecast.int.test.ts, forecast.perf.test.ts  A
packages/revision/src/queue/{features,load,plan,session,explain}.ts + tests                M
packages/revision/src/queue/session.int.test.ts (+ exam cases), session.perf.int.test.ts (+ exams)  M
packages/revision/src/test/seed.ts                             M  seedExam, cards with chosen S / last review
packages/revision/src/index.ts                                 M  exports
apps/web/lib/exams.ts, exams.test.ts                           A  deps, process-wide forecast cache, examErrorResponse
apps/web/app/api/exams/route.ts, [id]/route.ts, [id]/forecast/route.ts   A
apps/web/app/exams/page.tsx, exam-list.tsx                     A  list + delete confirmation
apps/web/app/exams/new/page.tsx, [id]/edit/page.tsx, exam-form.tsx       A  setup + trade-off text
apps/web/app/exams/[id]/page.tsx, forecast-view.tsx, bars.tsx  A  forecast
apps/web/app/review/review-session.tsx                         M  "Plan for an exam" link on done; reason line
apps/web/app/page.tsx                                          M  "Exams" nav link (Anurag's shell, flagged)
apps/web/e2e/exams.e2e.mts                                     A
packages/docs/task-distribution.md (+ README index if needed)  M  Phase 3 exam boxes
packages/docs/revision-engine/11-decisions.md                           M  D-53+ (local, not staged)
```

---

## 6. Design decisions (recommended)

| ID    | Decision                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| ----- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| EM-1  | **Base.** Commit the queue ranker on `feat/queue-ranker` as it is: category-only "why" line and the performance as measured. Push it and open its PR, then branch `feat/exam-mode` from that commit. Exam mode never builds on an uncommitted tree.                                                                                                                                                                                                                                                                                                                                                     |
| EM-2  | **Scope column `topic_keys text[]`**, values `src:<source_id>`. The contract names it `topic_keys` with a strict pattern, widened later by one additive change for `topic:<uuid>`. When topics land, a migration can map `src:` keys to the matching topics. Logged as D-53.                                                                                                                                                                                                                                                                                                                            |
| EM-3  | **One contract PR for Anurag**: the exam shapes plus QD-13's optional `reason` and `backlog`. Without `reason` the exam "why" line (ER3.6, ER5.4) cannot reach the screen. If he rejects `reason`, the screen keeps the category line and the exam line stays server-only.                                                                                                                                                                                                                                                                                                                              |
| EM-4  | `ExamForecast` follows 07 §6, with these additions:<br>• `plan.histogram`, for the "now vs with plan" view<br>• `headline`: a discriminated union of the template inputs<br>• `approximate`<br>• `lapse_rate`<br><br>Also: `topic_ids` → `topic_keys`; templates and `renderExamHeadline` live in contracts, so the UI and Anurag's panel have no logic.                                                                                                                                                                                                                                                |
| EM-5  | `target_retention` is **double precision**, not 03's `real`. float4 reads 0.9 back as 0.8999999762, which breaks the at-target count at exactly T. The API takes any number in [0.8, 0.97]; the screen's slider steps by 0.01.                                                                                                                                                                                                                                                                                                                                                                          |
| EM-6  | **`intervalModifier(T)` in `packages/scheduler`**, from `computeDecayFactor(default_w)`, the same parameters as `fsrs6V1`: `m(T) = (T^(1/decay) − 1)/factor`. It is used by the closed-form test and the trade-off text.<br>• The setup page passes server-computed multipliers `1/m(T)` for T = 0.80…0.97, so the client bundle doesn't need ts-fsrs.<br>• Trade-off text: "At 95 % each question needs about 2.5× the memory strength it needs at 90 %, so expect far more reviews."                                                                                                                  |
| EM-7  | **The exam day**:<br>• `exam_at` = start of the exam's local day.<br>• _Queue-active_ ⟺ `exam_at > now`, so the term and exam-due are 0 on the exam day (07 §4.1, §4.3).<br>• _Listed as today_ while `exam_date = today`.<br>• `exam_passed` ⟺ `exam_date < today`.<br>• On the exam day the forecast has `days_left = 0`, `if_nothing_more` only, `required = recommended = minutes = null`, `per_day = []`, the with-plan figures equal to the if-nothing-more ones, and status `on_track` (all at target) or `infeasible`.<br>This resolves the contradiction in 07 §8 ("ramp near 1"); see §13 Q3. |
| EM-8  | **Forecast items = what the queue can serve**: readable, live, `cfg.servedTypes` (MCQ). Cloze and short-answer rows are never served, so counting them as unseen would make every exam infeasible. Pending items are excluded. Unseen items use `registry.active`.                                                                                                                                                                                                                                                                                                                                      |
| EM-9  | **Never-reviewed in-scope items come first in the new pool**, as a hard rule on top of priority:<br>• `loadPools` orders in-scope new items first _before_ the 200 cut.<br>• `rankFresh` sorts by (exam term > 0) descending, then `byRank`.<br>The old pool and `rank()` are untouched, so the golden stays.<br>Trade-off: with priority alone, an exam 30 days away (ramp 0.05) would not always beat a weaker out-of-scope topic. The brief asks for "ahead" (§13 Q4).                                                                                                                               |
| EM-10 | **Exam-due entries are marked `exam_due: true`**, with category `review` (no contract enum change). `entryStates` keeps them _open_ until done, retired, unreadable or pending, not until a cutoff. `canExtend` and "study more" include the exam-due pool.                                                                                                                                                                                                                                                                                                                                             |
| EM-11 | **The "why" line** comes from `exam_ref` and the session's now:<br>• _seen_: "Your exam is in {d} days and your predicted recall here is {R} %."<br>• _never reviewed_: "New material for your exam in {d} days."<br>• d = 1 reads "tomorrow".<br>`reasonFor` gets `examDays` and `rExam` in `ReasonContext`.                                                                                                                                                                                                                                                                                           |
| EM-12 | **Limits, against runaway compute**:<br>• `exam_date ≤ today + 365`<br>• ≤ 10 upcoming exams per user (`too_many_exams`)<br>• ≤ 200 scope keys<br>The simulation is O(daysLeft · N) for due checks plus at most capacity · daysLeft scheduler calls.                                                                                                                                                                                                                                                                                                                                                    |
| EM-13 | **Forecast cache**: a process-wide TTL map (10 min, at most 500 entries, injected clock) on `globalThis` in the web app, like the median cache.<br>• Key: SHA-256 of examId, localDate, target, `updated_at`, the item states (id, version, last review, due), slots, λ and avgCost.<br>• `now` is not in the key, so within the TTL a stored result is returned with its own `computed_at`.<br>• The DB read always runs; only the simulation is skipped.                                                                                                                                              |
| EM-14 | **Auth parity**: the exam routes call `getSession()` → 401, exactly like `/api/review/*`. The 18+ gate is enforced at signup (`dobSchema`); no route re-checks it. EA7's "age gate" is covered by the existing signup validation, noted in the test file.                                                                                                                                                                                                                                                                                                                                               |
| EM-15 | **Validation rules**:<br>• A PATCH checks only the fields it sends.<br>• Stored scope keys whose note was later deleted stay in the row; they are ignored by the queue and forecast, and shown as "(deleted note)".<br>• A scope whose readable keys cover zero items is allowed (forecast `no_items`).<br>• Every key **sent** must parse and be readable (`canAccessSource`), else `unreadable_scope`.<br>• The date is checked against `localDateOf(now, tz)` from the request's clock.                                                                                                              |
| EM-16 | **Simulation details**:<br>• Day boundaries from `localDayStarts(today, daysLeft, tz)`, built on `startOfNextLocalDay`, so DST is handled.<br>• Midday = day start + 12 h; day 0 uses max(now, midday).<br>• A seen item's first due date is its effective due date, min(due_at, misconception_until).<br>• Unseen items go in the queue's fixed new-pool order.<br>• Ties are broken by item id.<br>• `requiredCapacity`: binary search over [0, N], then step down while C−1 still passes, so the returned C passes and C−1 fails even if the search is not monotone.                                 |
| EM-17 | **SM-2 and mixed versions**: each card uses `registry.get(version)`. `approximate = true` when any seen in-scope card's state is not FSRS (`kind` is sm2 or placeholder), with a matching assumption line. `scheduler_version` = the active scheduler's version. The SM-2 test injects a registry with `sm2V1`, because production doesn't register it.                                                                                                                                                                                                                                                 |
| EM-18 | **Performance budgets**:<br>• Forecast: 2 000 items × 30 days < 100 ms locally, a perf test with a printed timing.<br>• Session build with one exam covering half the cards: re-run `session.perf.int.test.ts` and report the delta against QA7's current ~300 ms. Expect +1 query and fewer than 10k retrievability calls; no new target.                                                                                                                                                                                                                                                              |

---

## 7. Edge cases

| #   | Case                                                                          | Behaviour                                                                                                                                                                  |
| --- | ----------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| E1  | Exam today                                                                    | Listed as "today". Inactive for the queue (term 0, no exam-due). The forecast has `days_left = 0`, if-nothing-more only, and status `on_track` or `infeasible` (EM-7).     |
| E2  | Exam tomorrow                                                                 | One study day; the plan block exists and is usually `infeasible` with many unseen items.                                                                                   |
| E3  | Exam date in the past (create, or PATCH to a past date)                       | 400 `invalid_date`. A stored exam whose date has passed is `exam_passed`, hidden from the default list and inactive.                                                       |
| E4  | Date more than 365 days ahead                                                 | 400 `date_too_far`.                                                                                                                                                        |
| E5  | Target 0.79, 0.98 or NaN                                                      | 400 `invalid_target` (the brief governs over 07 §6's clamp).                                                                                                               |
| E6  | Empty scope, a malformed key, or a key for someone else's or a missing source | 400 `empty_scope` or `unreadable_scope`, with `field: "topic_keys"`.                                                                                                       |
| E7  | An 11th upcoming exam                                                         | 400 `too_many_exams`.                                                                                                                                                      |
| E8  | A note in the scope is deleted later                                          | Its key stays and is ignored. Its items have cascaded away, so they leave the queue and the forecast on the next call. All keys dead → `no_items`.                         |
| E9  | An item is retired after the exam was created                                 | Excluded by the live filter (forecast and queue).                                                                                                                          |
| E10 | An item added to a scope note later                                           | Counted as unseen; it raises the required capacity.                                                                                                                        |
| E11 | Target edited                                                                 | `updated_at` changes, so the cache misses. The queue changes in the next session or on "study more" (ER3.5).                                                               |
| E12 | Exam created mid-day                                                          | Today's saved plan is unchanged (D-47). "Study more" uses the exams as they are now and unions `meta.exam_ids`. An empty saved plan is rebuilt with them on the next call. |
| E13 | Exam deleted mid-day                                                          | Today's entries keep their stored features. Exam-due entries stay open (EM-10). Tomorrow's plan has no term for it.                                                        |
| E14 | An item in several exams                                                      | Max term. The `exam_ref` is the exam with that max: ties go to the earlier exam_at, then the smaller id.                                                                   |
| E15 | Target 0.9                                                                    | Exam-due is empty by construction. EA6 asserts it is empty at 0.9 and non-empty at 0.95.                                                                                   |
| E16 | Exam-due item also flagged misconception                                      | Already due (effective due); no double entry (deduped by item id).                                                                                                         |
| E17 | A never-reviewed in-scope item with more than 200 new items in the bank       | It survives the cut (EM-9). The new cap of 25 % still applies; a cold start lifts it.                                                                                      |
| E18 | SM-2, placeholder or mixed-version cards                                      | Each through its own scheduler; `approximate` plus the assumption line (EM-17).                                                                                            |
| E19 | A user with no `revision_settings`                                            | The default zone and budget (`userRevisionSettings`).                                                                                                                      |
| E20 | DST-skipped midnight (America/Santiago)                                       | `startOfLocalDate` uses `startOfNextLocalDay`, so `exam_at` is 01:00 local. Tested.                                                                                        |
| E21 | Required capacity 0 (everything already safe and nothing unseen)              | `on_track`; `per_day` all 0; `minutes` 0.                                                                                                                                  |
| E22 | Another user's exam id, or a non-uuid id                                      | 404 on every route.                                                                                                                                                        |
| E23 | Fewer than 30 solo reviews                                                    | λ = 0.15.                                                                                                                                                                  |
| E24 | User deleted                                                                  | Exams cascade (FK).                                                                                                                                                        |

---

## 8. Roadmap

Each subtask: Step A gives a recommendation → approval → Step C writes the code. Then verify, and commit only when you say so.

### Phase 0 — Base

**0.1 Commit the queue ranker and branch**

- Prerequisite: your decisions on QD-13 and QA7 (EM-1).
- Steps:
  - Commit the ranker on `feat/queue-ranker` and push it.
  - Create `feat/exam-mode` from it.
  - Run `npm run infra:up`.
- Verify:
  - `npm run check` is green.
  - `npm run test:integration` is green, revision included.
  - The golden test is green.
  - The 4 review E2E tests pass.
- Depends on: nothing.

### Phase 1 — Shared contract and schema (gated: both approvals)

**1.1 Contracts** (§4.3, EM-2/3/4)

- Steps:
  - Add `exam.ts` with the templates and `renderExamHeadline`.
  - Add the `review.ts` optional fields.
  - Add the fixtures (6 forecast statuses) and tests: each fixture validates; the headline union is enforced by status; old review fixtures still parse.
- Verify: the contracts tests pass and every workspace typechecks.
- Gate: send the proposal to Anurag. Building on it locally is fine; merging is not.
- Depends on: 0.1.

**1.2 Migration** (§4.1, EM-5)

- Steps:
  - Add the `Exam` model.
  - Create the migration with `prisma migrate dev --create-only`, then add the CHECKs.
  - Apply it to the dev DB.
- Verify:
  - The throwaway-DB setups pick it up.
  - An integration test inserts 0.9 and reads back exactly 0.9.
  - The CHECK rejects `{}` and 0.98.
  - A user delete cascades.
  - The CI migration job runs it twice (idempotent).
- Depends on: 0.1.

### Phase 2 — Pure exam core

**2.1 Time and closed form** (EM-6, EM-16)

- Steps:
  - Add `startOfLocalDay`, `startOfLocalDate` and `localDayStarts`.
  - Add `intervalModifier` and `recall.ts`.
- Tests:
  - Time cases: IST, UTC, Santiago DST, and exactly at midnight.
  - The m(T) table from 07 §2.
  - EA1 property: ≥ 3000 seeded (S, t, T) cases, tolerance 1e-9.
  - EA2 §3.1 golden.
  - EA3 R_exam properties. "Never lowers" is checked for grades 2–4 before the exam; if Hard ever fails, stop and report rather than widen the tolerance.
- Depends on: 0.1.

**2.2 Exam term** (ER3.2)

- Steps: `term.ts`, with the constants from `QueueConfig.exam`.
- Tests:
  - EA2: the 07 §3.4 golden, every row and the × w2 column.
  - EA3: 0 out of scope, 0 at or after `exam_at`, non-decreasing as `now` advances, ≤ 1.
  - Max over exams and its tie rule.
- Depends on: 2.1.

**2.3 Simulation** (ER4.1, EM-16)

- Steps: `simulate.ts`.
- Tests (EA4):
  - determinism;
  - deep-frozen inputs are never mutated;
  - `daysLeft = 0`;
  - reviews before new items and lowest R first;
  - at most one review per item per day;
  - capacity = N maximises at-target.
- Depends on: 2.1.

**2.4 Capacity and forecast assembly** (ER4.2–4.4, §4.7)

- Steps: `forecast.ts` and `cache.ts`.
- Tests:
  - `requiredCapacity` passes at C and fails at C−1, over randomised sets.
  - Infeasible sets.
  - λ with fewer than 30 reviews and with a full window.
  - Every status row, the exam-today variants, and the headline inputs (EA5).
  - Assumptions and `approximate`.
  - A 07 §5.4-like synthetic sanity check (shape only, not a golden).
  - Cache TTL, eviction and key sensitivity.
  - Perf: 2 000 × 30 < 100 ms.
- Depends on: 1.1, 2.2, 2.3.

### Phase 3 — The engine with the database

**3.1 Exam service** (§4.4, EM-12/14/15)

- Steps: `validate.ts`, `exams.ts` and `examScopeOptions`.
- Integration tests:
  - create, list (ordering and `include_past`), update and delete;
  - every EA7 validation code;
  - someone else's exam → `not_found` (EA6);
  - the 11th exam is rejected;
  - a deleted note shows up as a null title.
- Depends on: 1.1, 1.2, 2.1.

**3.2 Queue integration** (ER3.2–3.6, EM-9/10/11)

- Steps:
  - Pools: exams and `notDue`; in-scope-first new pool.
  - `planFor`: exam-due, `exam_ref`, `meta.exam_ids`.
  - `entryStates` and `canExtend`.
  - Extension union.
  - Explain message.
  - `reason` on `nextInSession`'s entry, behind EM-3.
- Unit tests:
  - `planFor` with exams;
  - `rankFresh`;
  - **the golden test unchanged (EA9)**;
  - every existing queue test still green.
- Integration tests (EA6):
  - day 1 without an exam, create the exam, day 2: the persisted entries have exam > 0 and `meta.exam_ids` lists the exam;
  - an exam-due entry at 0.95 is planned, served and stays open, and is absent at 0.9;
  - a deleted note or a retired item leaves the next plan;
  - "study more" after an exam is created mid-day.
- Perf re-measure (EM-18).
- Depends on: 2.2, 3.1.

**3.3 Forecast IO** (ER4.5, EM-13/17)

- Steps: `load.ts` and `forecast-io.ts`.
- Integration tests:
  - the forecast reflects a retired item or a deleted note (EA6);
  - someone else's exam → `not_found`;
  - an injected SM-2 registry → `approximate`;
  - a second call within 10 min hits the cache, and a PATCH of the target misses it.
- Depends on: 2.4, 3.1.

### Phase 4 — Web

**4.1 API routes** (§4.6)

- Steps:
  - The five handlers, using `sessionDeps`.
  - `lib/exams.ts`: deps, the cache on `globalThis`, `examErrorResponse`.
- Tests:
  - A unit test for the error → status mapping.
  - A manual `curl` pass: 401 without a cookie; 400 codes; 404 for a foreign id.
- Read `apps/web/AGENTS.md` and the Next route-handler docs first.
- Depends on: 3.1, 3.3.

**4.2 Screens** (ER5.1–5.4)

- `/exams`: the list with days left, edit, and delete with an inline "Delete this exam? Yes / Cancel".
- `/exams/new` and `/exams/[id]/edit`: the form with date (min = today), note checkboxes, the target slider and the trade-off line.
- `/exams/[id]`: the headline, two CSS histograms, the daily bars and the footnote. Reachable from the list, not only after setup.
- The "Exams" nav link.
- The review screen: a "Plan for an exam" link in "Done for today", and the `reason` line when it is present.
- The confidence → options flow and the hydration rule stay untouched.
- Verify: typecheck; a manual pass at 400 px width; keyboard-reachable controls.
- Depends on: 4.1.

**4.3 Playwright** (EA8)

- Steps:
  - Add `e2e/exams.e2e.mts`. It seeds a student with a note of 6 MCQs (some with card states) through the DB, then:
    - creates an exam 7 days ahead covering the note;
    - checks the forecast's headline sentence and the daily-plan bars;
    - edits the target 0.90 → 0.95 and checks that the required/recommended figures and the sentence change;
    - deletes the exam with the confirmation.
  - Also check that the existing review E2E tests are unaffected.
- Verify: `npm run test:e2e -- --output <dir outside apps/web>`.
- Depends on: 4.2.

### Phase 5 — Docs and final

**5.1 Docs and final verification**

- Steps:
  - `packages/docs/task-distribution.md`: tick the Phase 3 exam boxes.
  - D-53+ in the local `11-decisions.md`, including the scope deviation (EM-2) and the 07 §8 correction (EM-7).
  - The PR text flags the migration, the contract change and Anurag's nav file.
- Final checks:
  - `npm run check`
  - all integration tests
  - E2E
  - a manual smoke on the dev DB: an exam on a real note, then the forecast, then tomorrow's session has exam features
- Depends on: all.

---

## 9. Verification matrix

| Criterion | Test                                                                                                      | Subtask  |
| --------- | --------------------------------------------------------------------------------------------------------- | -------- |
| EA1       | `exam/recall.test.ts` property (≥ 3000 cases) + `scheduler/fsrs.test.ts` m(T) table                       | 2.1      |
| EA2       | `exam/recall.test.ts` (§3.1) + `exam/term.test.ts` (§3.4)                                                 | 2.1, 2.2 |
| EA3       | `exam/recall.test.ts`, `exam/term.test.ts` properties                                                     | 2.1, 2.2 |
| EA4       | `exam/simulate.test.ts`, `exam/forecast.test.ts`                                                          | 2.3, 2.4 |
| EA5       | `contracts/exam.test.ts`, `fixtures.test.ts`; `exam/forecast.test.ts` status rows                         | 1.1, 2.4 |
| EA6       | `queue/session.int.test.ts` (exam cases), `exam/forecast.int.test.ts`, `exam/exams.int.test.ts`           | 3.1–3.3  |
| EA7       | `exam/exams.int.test.ts` (codes) + `apps/web/lib/exams.test.ts` (mapping) + E2E 401; age = signup (EM-14) | 3.1, 4.1 |
| EA8       | `apps/web/e2e/exams.e2e.mts`                                                                              | 4.3      |
| EA9       | `queue/rank.test.ts` golden, file not edited (`git diff` shows nothing)                                   | 3.2      |
| EA10      | `npm run check`                                                                                           | 5.1      |

---

## 10. Risks

| #   | Risk                                                                                                             | Mitigation                                                                                   |
| --- | ---------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| R1  | Anurag delays the migration or the contract                                                                      | Phase 2 is pure and needs neither. Ask in 1.1 before Phase 3.                                |
| R2  | The queue ranker's PR changes during review, so the exam branch must rebase                                      | Keep the queue diffs small and in the named files. Rebase after each ranker review round.    |
| R3  | Session build performance (QA7, already ~300 ms locally) gets worse                                              | Measure in 3.2 (EM-18); exam work is O(in-scope cards × exams). Raw SQL stays your decision. |
| R4  | A forecast on a big scope with a far date is slow                                                                | EM-12 limits, the perf test, the cache.                                                      |
| R5  | "Never lowers R_exam" fails for Hard in some FSRS corner                                                         | The property test finds it in 2.1; then stop and report, don't loosen it.                    |
| R6  | Fixture merge conflicts with `feat/background-generation` (both edit `fixtures/index.ts` and `fixtures.test.ts`) | Whichever merges second rebases; the additions are disjoint.                                 |
| R7  | The UI redesign (`feat/ui-reactbits`) restyles the shell and the review screen                                   | New pages use the existing `components/ui`; touch `app/page.tsx` by one line only.           |
| R8  | Spec ambiguities (exam day, ordering, target type)                                                               | Settled as EM-7, EM-9 and EM-5, listed in §13 for your call.                                 |

---

## 11. Rollout

1. Merge after Anurag approves the migration and the contract (one PR, both flagged).
2. Deploy. The migrate job runs before the apps (`deploy.sh`).
3. Nothing changes for users without exams: the term is 0 and exam-due is empty.

**Rollback:** revert. The `exams` table stays, unused. Plans saved with `exam_due` or `exam_ref` still parse, because the old schema strips unknown keys (`z.object`, not strict).

---

## 12. Conventions for the implementing session

- Read the files a subtask names and the spec sections it cites. For any `apps/web` change, also read `apps/web/AGENTS.md` and the matching Next.js guide.
- Pure modules never read the clock: `now` and `today` are passed in; IO modules take the clock from deps.
- Prisma only; raw SQL only for advisory locks. Access always through `itemsReadableBy` and `canAccessSource`.
- Constants only in `config.ts` (`DEFAULT_QUEUE`, `DEFAULT_EXAM`).
- `packages/contracts` and `packages/db` change only in 1.1 and 1.2. `packages/scheduler` gets only `intervalModifier`. No new dependencies.
- Doc comments on exported symbols, citing the spec section; Prettier width 100.
- Tests:
  - Unit tests in `*.test.ts`; DB tests in `*.int.test.ts` (fresh users, assertions filtered to them).
  - Randomised tests are seeded and print the seed.
  - Goldens are never edited to make them pass.
- E2E runs with `--output` outside `apps/web`. Stop `next dev` by its node process.
- Git:
  - Work on `feat/exam-mode`, one conventional commit per subtask.
  - Commit, push and open a PR only when you say so; never stage `docs/`.
  - The PR is flagged **migration + contract change** and asks Anurag to review it.

---

## 13. Open questions for review

1. **Base (EM-1).** Exam mode needs the queue ranker, which is still uncommitted.
   - **Recommendation:** commit the ranker as it is (category-only "why" line, performance as measured), open its PR, and branch from it.
2. **Approvals (EM-2, EM-3).** Send Anurag one proposal covering:
   - the `exams` table, with topic keys instead of topic ids;
   - the exam contracts;
   - QD-13's `reason`/`backlog`, which the exam "why" line needs.

   **Recommendation:** yes, send it now, before Phase 3.

3. **The exam day (EM-7).** On the exam day itself, the queue gives the exam no boost and the forecast shows only "if nothing more". This follows 07 §4.1, which contradicts 07 §8.
   - **Recommendation:** yes. The alternative is `exam_at` = the end of the exam day, which changes every number in 07.
4. **New-pool ordering (EM-9).** Should in-scope new questions always come first, even when the exam is a month away?
   - **Recommendation:** yes, as the brief says. Ranking by priority alone wouldn't guarantee it.
5. **Target storage (EM-5).** Use `double precision` instead of 03's `real`, and reject a target outside 0.8–0.97 with a 400 instead of clamping it.
   - **Recommendation:** yes to both.
6. **Limits (EM-12).** At most 365 days ahead, 10 upcoming exams and 200 notes per exam.
   - **Recommendation:** yes.
