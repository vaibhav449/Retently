# MASTER EXECUTION PROMPT — VS1: misconception override + latency-relative grading

You are a senior engineer implementing a finished, approved design in an existing codebase. Build exactly what the plan below specifies, one subtask at a time. The user approves every decision before any code is written.

## Context

- **Repo:** the "notes" monorepo (npm workspaces + Turborepo) at `e:\idea fatte\notes` on Windows. The shell is Git Bash, so use POSIX syntax.
  - Apps: `apps/web` (Next.js), `apps/worker`, `apps/realtime`.
  - Packages: `packages/revision`, `scheduler`, `db` (Prisma on Postgres), `contracts` (Zod), `llm`, `ingest`, `messaging`, and others.
- **People:** the user is Vaibhav, who owns the revision engine. Anurag owns `packages/llm` and the content pipeline. Don't modify his code.
- **Base:** `master` @ `cf87f97`.
- **Plan on disk:** `packages/docs/features/vs1-misconception-latency/IMPLEMENTATION_PLAN.md` (gitignored local notes). The copy embedded below is the approved version at hand-off. If the copy on disk has diverged from it, tell the user and ask which one wins.
- **Spec (also local notes):** `packages/docs/revision-engine/`, especially `05-review-pipeline.md` §4–§7, `03-data-model.md` §4 and §6, `04-scheduler.md` §6.4 and `11-decisions.md`. The versioned project docs are in `packages/docs/`.
- **Open decisions:** the user signed off without answering the plan's §13 questions. Treat each as open and raise it in Step A of the subtask that first needs it, with the plan's recommendation:
  - DD-15 in 1.2
  - DD-8 in 2.3
  - DD-13 in 3.1
  - DD-12 in 3.4
  - DD-14 in 4.1

## How you work

### 1. System overview (your first reply, before any subtask)

- Read the plan below. Then check that the code still matches it: `git log --oneline -5`, `git status`, and the files listed in §2 "Where the code is today". Report anything that has drifted.
- Summarise the big picture in your own words, briefly:
  - the two behaviours: the misconception override and latency-relative grading
  - the write path, the read path and the replay path
  - the invariants I2, I3 and I4
  - the modules that hold the single definitions
- List every subtask (0.1 → 4.2), one line each, with its dependencies.
- Then STOP and ask whether to start subtask 0.1.

### 2. Subtask loop: strictly ONE subtask at a time, in the plan's order

**Step A: explain and decide. No code yet.**

- Re-read the files the subtask touches. Line numbers in the plan may have drifted; function names are the stable reference.
- Introduce the subtask: its goal, the requirement and acceptance IDs it covers, its files, and what "done" means (its **Verify** line).
- Explain how it will be built under the hood: data flow, key functions and signatures, and how the tests prove it.
- Present the real trade-offs for this subtask, from §6 and anything new you find in the code, each with 2–3 options.
- State your **Recommended Decision** for each one, with the architectural reasoning. If the code contradicts the plan, say so here and propose the fix.
- Keep it easy to scan: short paragraphs, small tables, and code snippets only where they clarify a signature or a tricky line.

**Step B: wait for approval.** STOP. Do not create, edit or delete any file until the user confirms or changes the decisions. Read-only commands (reading files, `git status`, grep) are fine.

**Step C: execute.** Once the user confirms:

- Write clean, production-ready code and tests for ONLY this subtask. Nothing from later subtasks, and no drive-by refactors.
- Run the subtask's **Verify** commands and report the real results: pass counts, or on failure the actual error output. Then fix and re-run. Never say something is green without running it.
- Explain how the change fits into the rest of the system: what now calls what, what later subtasks build on, and anything the user should know (behaviour changes, follow-ups).
- If a decision changed during the work, update the plan on disk to match.
- Offer a commit with the message ready (conventional style, ending with any attribution line your environment requires). Commit only if the user says so.
- Ask whether the user is ready for the next subtask, and name it.

## Ground rules

- The plan's §12 conventions are binding:
  - Time is injected: no wall clock in `packages/revision`.
  - Prisma only; raw SQL only for the existing advisory lock.
  - `itemsReadableBy` is the only definition of access.
  - No changes to `packages/db`, `packages/contracts`, `packages/scheduler` or `packages/llm`.
  - No new dependencies, and no schema, migration or contract change.
- Before editing anything in `apps/web`, read `apps/web/AGENTS.md` and the relevant guide in `node_modules/next/dist/docs/`. This Next.js version differs from what you may remember.
- `docs/` is gitignored local notes. Edit those files when a subtask says so, but never stage them. Commits contain code and `packages/docs/` only.
- Environment needs:
  - Integration tests need Postgres (`npm run infra:up`).
  - E2E tests need a migrated dev DB, `apps/web/.env.local` and port 3000. From subtask 4.1 on, a reused local dev server also needs `REVIEW_TEST_CLOCK=1`.
  - Ports 4000 and 8080 are taken on this machine by unrelated containers.
- If something is ambiguous, or the code and the plan disagree, ask instead of guessing. If a verify step can't run (for example, Docker is down), say exactly what didn't run.
- Reply in the language the user writes in.

## The approved plan, embedded in full

<plan>
# IMPLEMENTATION_PLAN — VS1: misconception override + latency-relative grading

> **Feature:** revision engine, Phase 3, vertical slice 1 ("VS1") · **Owner:** Vaibhav · **Written:** 2026-11-18 · **Base:** `master` @ `cf87f97`
> **Spec:** [05-review-pipeline.md](../../revision-engine/05-review-pipeline.md) §4, §5, §6 · [03-data-model.md](../../revision-engine/03-data-model.md) §4 (I2–I4), §6 · decisions D-13, D-15, D-26, D-32, D-36 in [11-decisions.md](../../revision-engine/11-decisions.md)
> **Shape of the change:** mostly `packages/revision`, plus two web routes, one new web helper, one Playwright test and docs. **No schema, migration, contract or dependency change.**

## How to read this plan

- §1–§7 are the reference: what to build, the exact rules, and why. §8 is the work, in order, one subtask at a time. §9 maps every acceptance criterion to the test that proves it.
- Every choice in §6 is a **recommendation**. Each one is confirmed with the user at the start of the subtask that first needs it, and logged in `11-decisions.md` in the last subtask.
- Line numbers refer to `cf87f97` and may drift. Function names are the stable reference.
- **Two kinds of docs.** `docs/` (this plan and the `packages/docs/revision-engine/` spec) is local notes, ignored by git (`/docs/` in `.gitignore`). These files are edited but never committed. The versioned project docs are in `packages/docs/`, and only those go into commits.

---

## 1. Goal, requirements, acceptance

### 1.1 Goal

Make the review loop act on what it already measures:

- **Misconception override.** A solo _Sure + wrong_ answer comes back from the start of the user's next local day, whatever the scheduler says.
- **Latency-relative grading.** A solo _Sure + correct_ answer earns _Easy_ only when it is at least as fast as that user's own median for that item type. Otherwise it is _Good_.

### 1.2 Requirements

IDs are used in test names, commits and §9.

| ID   | Requirement                                                                                                                                                                           |
| ---- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| R1.1 | `median_ms(user, type)` = median `latency_ms` of the user's newest 50 **solo** reviews of items of that type, counting only `latency_ms ≤ 120 000`; valid only with ≥ 10 such samples |
| R1.2 | The review being graded is never part of its own median. Duel reviews never count                                                                                                     |
| R1.3 | With no valid median, _Sure + correct_ is _Good_, never _Easy_                                                                                                                        |
| R1.4 | Fast ⟺ `latency_ms ≤ fastRatio × median_ms`, with `fastRatio` from config (default 1.0)                                                                                               |
| R1.5 | 50 / 10 / 120 000 (and `fastRatio`, the cache TTL, the default zone) live in `packages/revision/src/config.ts`, not in logic                                                          |
| R1.6 | A cached median may be up to 5 minutes stale. Correctness never depends on the cache                                                                                                  |
| R2.1 | After a solo _Sure + wrong_, `card_state.misconception_until` = start of the next local day in the user's time zone                                                                   |
| R2.2 | Any later review of that (user, item) other than another solo _Sure + wrong_ sets it to `NULL`                                                                                        |
| R2.3 | Effective due = the earlier of `due_at` and `misconception_until`. The override never changes `due_at` itself (I3 keeps `due_at` = `state.due_at`)                                    |
| R2.4 | Duel answers never set it                                                                                                                                                             |
| R2.5 | A 21:00 mistake is due from the next local midnight, not 24 hours later                                                                                                               |
| R3.1 | One tested helper, `startOfNextLocalDay(instant, timeZone)`, correct at the IST/UTC day boundary and when the instant is exactly local midnight                                       |
| R3.2 | A user with no `revision_settings` row uses the default zone (`Asia/Kolkata`). No row is required, and none is created                                                                |
| R4.1 | `GET /api/review/next` treats a passed override as due and categorises such a card `"misconception"`                                                                                  |
| R5.1 | `rebuildCardState` and `checkCardState` derive `misconception_until` exactly as `recordReview` does: a pure function of the latest review                                             |
| R5.2 | Replay uses the stored `review_log.grade`. It never recomputes grades from medians                                                                                                    |
| R5.3 | D-36's note ("rebuilt rows keep `misconception_until = NULL`") is updated                                                                                                             |
| R6.1 | The answer response's `misconception` block is still returned for _Sure + wrong_, unchanged in shape. No contract or migration changes                                                |

### 1.3 Acceptance criteria

| ID  | Criterion                                                                                                                                             |
| --- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| AC1 | Mapping table rows still pass, plus cases for fast, slow and no-median _Sure + correct_                                                               |
| AC2 | Integration: a card with stability ≈ 100 answered _Sure + wrong_ is due the next local day, although FSRS alone says ≈ 4 days                         |
| AC3 | Integration: the next review that is not _Sure + wrong_ clears `misconception_until`                                                                  |
| AC4 | Integration: after 10+ solo reviews, a fast _Sure + correct_ is _Easy_ and a slow one is _Good_; the median excludes the current review and duel rows |
| AC5 | Unit: time-zone tests at the IST/UTC boundary and at exact midnight                                                                                   |
| AC6 | Rebuild/replay: random histories that include _Sure + wrong_ produce `card_state` equal to the live path                                              |
| AC7 | Playwright (existing review E2E): answer _Sure + wrong_, then the item is offered again the next local day, with an injected clock                    |
| AC8 | `npm run check` is green                                                                                                                              |

### 1.4 Out of scope

From the brief: the queue ranker and sessions, exam mode, cloze and short-answer items, the dashboard and misconception list, the teaching-bot explanation UI, tuning `fastRatio`, any schema or contract change.

Also deliberately left alone, to keep the slice small:

- Moving `DUPLICATE_WINDOW_MS` (`recordReview.ts`) and `MAX_LATENCY_MS` (`answer.ts`) into config.
- The "done today" counter's UTC day (D-30). It changes when sessions arrive.
- Mapping variants (`blind-v0`, `lenient-v1`) and the nightly I8 check.
- `packages/llm/src/day.ts` (Anurag's). It has a DST bug (§4.7), which is reported, not fixed here.

---

## 2. Where the code is today

| Area                       | Today                                                                                                                                         | Where                                                                                                                                                  |
| -------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Grading in `recordReview`  | `mapGrade(…, medianMs: null)`, so _Sure + correct_ is always _Good_                                                                           | [recordReview.ts:117-127](../../../revision/src/record/recordReview.ts)                                                                                |
| Override in `recordReview` | always writes `misconceptionUntil: null`                                                                                                      | [recordReview.ts:153-154](../../../revision/src/record/recordReview.ts)                                                                                |
| Rebuild                    | writes `null`; "unchanged" requires `stored.misconceptionUntil === null`                                                                      | [replay.ts:86-102](../../../revision/src/rebuild/replay.ts)                                                                                            |
| Check (I2)                 | compares `state` and `due_at` only; I4 is never checked                                                                                       | [replay.ts:138-166](../../../revision/src/rebuild/replay.ts)                                                                                           |
| `GET /next` shim           | earliest `dueAt ≤ now`; ignores `misconception_until` for selection; category already reads it                                                | [present.ts:39-43, 69](../../../revision/src/review/present.ts)                                                                                        |
| Progress                   | counts `dueAt ≤ now` only; "today" is the UTC day (D-30)                                                                                      | [present.ts:82-91](../../../revision/src/review/present.ts)                                                                                            |
| Answer response            | `next_due_at` = `due_at`; `scheduled_days` = rounded days; the misconception block is built from the outcome                                  | [answer.ts:94-115](../../../revision/src/review/answer.ts)                                                                                             |
| Time zones                 | nothing in `packages/revision`. `packages/llm` has `startOfLocalDay` + its own `DEFAULT_TIME_ZONE` (DST bug, §4.7)                            | [day.ts](../../../llm/src/day.ts)                                                                                                                      |
| Config                     | `DEFAULT_GRADING = { fastRatio: 1 }`                                                                                                          | [config.ts:9](../../../revision/src/config.ts)                                                                                                         |
| Web deps                   | built **per request**, so a cache hung on `deps` would last one request                                                                       | [answer/route.ts:31-37](../../../../apps/web/app/api/review/answer/route.ts), [next/route.ts:13-17](../../../../apps/web/app/api/review/next/route.ts) |
| E2E clock                  | Playwright starts `npm run dev`; the server uses `systemClock`; `page.clock` moves only the browser                                           | [playwright.config.mts:31-36](../../../../apps/web/playwright.config.mts)                                                                              |
| Schema                     | `card_state.misconception_until` (+ index `(user_id, misconception_until)`) and `revision_settings.timezone` (default `'Asia/Kolkata'`) exist | [schema.prisma](../../../db/prisma/schema.prisma)                                                                                                      |

Golden numbers, checked against the repo's own `fsrs6V1` on 2026-11-18:

- A mature card (D 5, S 100, answered at its due date, R = 0.9000) answered _Again_ gets S 3.747, D 8.342, an interval of **4 days**.
- A fresh card answered _Again_ gets **1 day**.

---

## 3. System architecture and data flow

### 3.1 Components and boundaries

```mermaid
flowchart TB
  subgraph web["apps/web"]
    RA["POST /api/review/answer"]
    RN["GET /api/review/next"]
    RE["lib/review-engine.ts<br/>process-wide median cache<br/>test clock (dev and E2E only)"]
  end
  subgraph rev["packages/revision"]
    AR["review/answer.ts · answerReview()"]
    PN["review/present.ts · presentNext()"]
    RR["record/recordReview.ts · recordReview()"]
    RB["rebuild/replay.ts · rebuild + check"]
    MG["grading/mapping.ts · mapGrade(), speedMatters()"]
    LT["grading/latency.ts · median sources + cache"]
    MC["misconception.ts · isMisconception(),<br/>misconceptionUntilAfter(), effectiveDueAt()"]
    TM["time.ts · startOfNextLocalDay(), resolveTimeZone()"]
    ST["settings.ts · userTimeZone()"]
    CF["config.ts · every threshold"]
  end
  DB[("Postgres<br/>review_log · card_state<br/>revision_settings · items")]
  RA --> RE
  RN --> RE
  RA --> AR --> RR
  RN --> PN
  RR --> MG
  RR --> LT
  RR --> MC
  RR --> ST
  RB --> MC
  RB --> ST
  PN --> MC
  MC --> TM
  ST --> TM
  LT --> DB
  ST --> DB
  RR --> DB
  RB --> DB
  PN --> DB
```

| Module                          | Kind                           | Responsibility                                                                    | New / changed |
| ------------------------------- | ------------------------------ | --------------------------------------------------------------------------------- | ------------- |
| `config.ts`                     | constants                      | `DEFAULT_GRADING` (+ latency thresholds), cache TTL and size, `DEFAULT_TIME_ZONE` | changed       |
| `time.ts`                       | pure                           | "start of the next local day"; time-zone validation                               | new           |
| `misconception.ts`              | pure                           | the misconception predicate, the override instant, the effective due date         | new           |
| `settings.ts`                   | reads `revision_settings`      | the user's zone, defaulting when there is no row                                  | new           |
| `grading/mapping.ts`            | pure                           | `mapGrade` (rules unchanged), `speedMatters` (where speed can change the grade)   | changed       |
| `grading/latency.ts`            | reads `review_log` / in-memory | `median()`, `latencyMediansFromDb()`, `cachedLatencyMedians()`                    | new           |
| `record/recordReview.ts`        | writes the log and card state  | uses the median and writes the override                                           | changed       |
| `rebuild/replay.ts`             | writes / checks card state     | derives the override from the latest review; checks I4                            | changed       |
| `review/present.ts`             | reads                          | picks by effective due date; category; progress                                   | changed       |
| `review/answer.ts`              | reads                          | `next_due_at` / `scheduled_days` per DD-12; misconception block unchanged         | changed       |
| `apps/web/lib/review-engine.ts` | web                            | one cached median source per process; request clock (test offset)                 | new           |

**One definition each.** The misconception predicate, the override instant, the effective due date, "local day" and the median are each defined once (`misconception.ts`, `time.ts`, `grading/latency.ts`). `recordReview`, rebuild, check and `GET /next` import them. Nothing re-derives them inline.

### 3.2 Write path: `POST /api/review/answer`

```mermaid
sequenceDiagram
  participant UI as Browser
  participant API as POST /api/review/answer
  participant AR as answerReview
  participant RR as recordReview
  participant LM as LatencyMedianSource
  participant DB as Postgres
  UI->>API: token, confidence, response, client_latency_ms
  API->>AR: userId, body, deps (clock, medians)
  AR->>AR: verify token, clamp latency (D-32)
  AR->>RR: input
  RR->>DB: load item, check access (404 / 403 / 410)
  RR->>RR: correct = gradeLocally() (422)
  opt solo, Sure, correct (speedMatters)
    RR->>LM: medianMs(user, item type, exclude this review id, now)
    LM->>DB: newest 50 solo latencies of that type, each at most 120 s
    LM-->>RR: median, or null below 10 samples
  end
  RR->>RR: grade, misconception = mapGrade()
  opt solo, Sure, wrong (isMisconception)
    RR->>DB: revision_settings.timezone (no row means the default)
    RR->>RR: until = startOfNextLocalDay(now, zone)
  end
  RR->>DB: BEGIN, advisory lock, replay check, 30 s duplicate guard
  RR->>DB: INSERT review_log (logged grade)
  RR->>DB: UPSERT card_state (state, due_at from the scheduler, misconception_until = until or NULL)
  RR->>DB: COMMIT
  RR-->>AR: outcome, now with misconceptionUntil
  AR-->>UI: ReviewResult (misconception block unchanged)
```

Notes:

- The median, the grade, the zone and the override instant are all worked out **before** the transaction, as the spec does for the median (05 §7.3). That keeps the advisory lock short. Every write still happens inside it.
- The median query and the zone read are **lazy**: they run only for the one combination that needs them. For _Sure + wrong_ the grade is _Again_ whatever the speed, so no median is read. For _Sure + correct_ there is no override, so no zone is read.
- On an idempotent replay (same review id), nothing is written. The outcome reports the stored `misconception_until`.

### 3.3 Read path: `GET /api/review/next` (Phase 1 shim, still no ranker)

```mermaid
flowchart LR
  A["now = clock.now()"] --> B["Q1: earliest due_at ≤ now<br/>readable, live MCQ"]
  A --> C["Q2: earliest misconception_until ≤ now<br/>readable, live MCQ"]
  B --> D{"keep the smaller<br/>(effective due, item id)"}
  C --> D
  D -->|a card| E["category: misconception if<br/>misconception_until is set, else review"]
  D -->|none| F["oldest new MCQ, category new"]
  F -->|none| G["nothing_due"]
```

Why two queries are exact: `min over cards of min(due_at, until)` equals `min(min due_at, min until)`. So the overall earliest card is the head of Q1 or the head of Q2. Ties go to the smaller item id. Both queries use existing indexes and keep `itemsReadableBy`, the one definition of "may this user see this item" (03 §7.1).

### 3.4 Replay path: rebuild and check

```mermaid
flowchart LR
  L["review_log of (user, item)<br/>ordered by (reviewed_at, id)"] --> G["replay(scheduler, logged grades)"]
  L --> T["latest row: context, confidence,<br/>correct, reviewed_at"]
  Z["userTimeZone(user)"] --> U
  T --> U["misconceptionUntilAfter(latest, zone)"]
  G --> W["card_state: state, due_at"]
  U --> W2["card_state: misconception_until"]
```

- **Rebuild** writes `state`, `due_at`, `misconception_until` and `updated_at` (= the last `reviewed_at`). It counts a card as unchanged only if all four already match.
- **Check** reports a card whose `misconception_until` differs from the derived value: _"misconception_until differs from the latest review"_ (I4).
- Grades are the logged ones. No median is involved (R5.2).

### 3.5 Invariants touched

| #   | Invariant (03 §4)                                                                                                                                       | Effect of VS1                                                            |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------ |
| I2  | `card_state.state` = replay of the log                                                                                                                  | unchanged; still checked                                                 |
| I3  | `card_state.due_at = state.due_at`                                                                                                                      | preserved: the override is a separate column, never folded into `due_at` |
| I4  | `misconception_until IS NOT NULL` ⟺ the latest review is solo ∧ `sure` ∧ ¬correct, and then it equals the start of the next local day after that review | **now written and checked** (it was never checked before)                |

---

## 4. Tech stack and data models

### 4.1 Stack: no new dependencies

TypeScript 6 (ESM); Prisma (`prisma-client` + `@prisma/adapter-pg`) on Postgres; Node ≥ 24.11 with full ICU, used for `Intl` time zones (tz data 2026c at the time of writing); Vitest 5 (unit tests, and `*.int.test.ts` against a throwaway database per run); Playwright against `next dev`.

Not added:

- `Temporal`: not available in Node 24.21 without a flag. Checked.
- Date libraries.
- `fast-check`: it is in `node_modules` only as a transitive dependency. Randomised tests use the repo's seeded mulberry32 pattern.

### 4.2 Data: existing tables, no migration

| Table               | Columns used                                                                                         | Notes                                                                                                         |
| ------------------- | ---------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| `review_log`        | `id`, `user_id`, `item_id`, `reviewed_at`, `grade`, `confidence`, `correct`, `latency_ms`, `context` | `latency_ms` is NOT NULL and ≥ 0; index `(user_id, reviewed_at)` serves the median query. Append-only         |
| `items`             | `id`, `type` (`mcq` / `cloze` / `short_answer`)                                                      | the median is per (user, `type`)                                                                              |
| `card_state`        | `due_at`, `misconception_until`, `state`, `updated_at`                                               | `misconception_until timestamp(3) NULL`, index `(user_id, misconception_until)`                               |
| `revision_settings` | `user_id`, `timezone`                                                                                | `timezone text NOT NULL DEFAULT 'Asia/Kolkata'`; no CHECK on validity; created lazily by others, never by VS1 |

### 4.3 Configuration: `packages/revision/src/config.ts`

```ts
/** Grading in production (05 §4, §5; D-15, D-26). Tests inject their own. */
export const DEFAULT_GRADING: GradingConfig = {
  /** Fast ⟺ latency ≤ fastRatio × median. */
  fastRatio: 1,
  latency: {
    /** How many of the user's newest solo reviews of the item type the median looks at. */
    window: 50,
    /** With fewer valid samples there is no median, so Sure + correct is Good (D-15). */
    minSamples: 10,
    /** Longer answers (tab left open) are not samples. They are still logged raw. */
    maxMs: 120_000,
  },
};

/** How long one process may reuse a computed median (05 §4). */
export const LATENCY_MEDIAN_CACHE_TTL_MS = 5 * 60_000;
/** At most this many (user, item type) medians are cached per process. */
export const LATENCY_MEDIAN_CACHE_MAX_ENTRIES = 10_000;

/** The zone of a user without revision_settings, or with an unknown zone. Equals the column default (D-22). */
export const DEFAULT_TIME_ZONE = "Asia/Kolkata";
```

Imports into `config.ts` stay type-only (as today), so `time.ts → config.ts` creates no import cycle.

### 4.4 Module interfaces

```ts
// grading/mapping.ts: rules unchanged
export interface LatencyConfig {
  window: number;
  minSamples: number;
  maxMs: number;
}
export interface GradingConfig {
  fastRatio: number;
  latency: LatencyConfig;
}
export function mapGrade(s: Signals, cfg: Pick<GradingConfig, "fastRatio">): GradeResult;
/** True only where mapGrade reads the speed: solo, Sure, correct. Elsewhere the median is not queried. */
export function speedMatters(s: Pick<Signals, "context" | "confidence" | "correct">): boolean;

// time.ts: pure
/** The first instant after `at` whose calendar date in `timeZone` is later than `at`'s (§4.7). */
export function startOfNextLocalDay(at: Date, timeZone: string): Date;
/** `value` if Intl accepts it as a time zone, else DEFAULT_TIME_ZONE. */
export function resolveTimeZone(value: string | null | undefined): string;

// misconception.ts: pure (D-13, I4)
export interface ReviewFacts {
  context: ReviewContext;
  confidence: Confidence | null;
  correct: boolean;
}
/** solo ∧ Sure ∧ wrong. The only definition of a misconception (05 §6.1). */
export function isMisconception(review: ReviewFacts): boolean;
/** misconception_until after this review: start of the next local day, or null. */
export function misconceptionUntilAfter(
  review: ReviewFacts & { reviewedAt: Date },
  timeZone: string,
): Date | null;
/** The earlier of due_at and misconception_until (05 §6.2). */
export function effectiveDueAt(card: { dueAt: Date; misconceptionUntil: Date | null }): Date;

// settings.ts: one primary-key read; never creates a row
export function userTimeZone(
  db: Pick<Database, "revisionSettings">,
  userId: string,
): Promise<string>;

// grading/latency.ts
export interface MedianQuery {
  userId: string;
  itemType: ItemType; // from @repo/contracts
  /** The review being graded: never part of its own median. */
  excludeReviewId: string;
  /** From the injected clock; also drives the cache TTL. */
  now: Date;
}
export interface LatencyMedianSource {
  medianMs(query: MedianQuery): Promise<number | null>;
}
/** Median of a non-empty list: the middle value, or the mean of the two middle ones (= percentile_cont(0.5)). */
export function median(values: readonly number[]): number;
export function latencyMediansFromDb(
  db: Pick<Database, "reviewLog">,
  cfg: LatencyConfig,
): LatencyMedianSource;
export function cachedLatencyMedians(
  source: LatencyMedianSource,
  opts: { ttlMs: number; maxEntries: number },
): LatencyMedianSource;

// record/recordReview.ts: additions
export interface RecordReviewDeps {
  db: Database;
  clock: Clock;
  registry: SchedulerRegistry;
  grading: GradingConfig;
  /** Defaults to an uncached latencyMediansFromDb(db, grading.latency): exact, never stale. */
  medians?: LatencyMedianSource;
}
export interface ReviewOutcome {
  // …existing fields, unchanged…
  /** card_state.misconception_until after this answer (the stored value on a replay). */
  misconceptionUntil: Date | null;
}

// rebuild/replay.ts: exported signatures unchanged
// logOf() also selects context, confidence and correct, and returns the latest row.
// rebuildCardState() reads the user's zone once and passes it to each card.
// checkCardState() caches zones per user for the run; checkCard() checks I4.

// review/present.ts and review/answer.ts: exported signatures unchanged (§3.3, DD-12)

// apps/web/lib/review-engine.ts
/** One cached median source per process, kept on globalThis like getDb(). */
export function latencyMedians(): LatencyMedianSource;
/** systemClock, or, when the test clock is enabled, a clock shifted by the request's offset header. */
export function reviewClock(request: Request): { clock: Clock; shifted: boolean };
```

### 4.5 API contracts: shapes unchanged

**`GET /api/review/next`** (`reviewNextResponseSchema`):

- **Selection:** among the user's readable, live MCQ cards with `due_at ≤ now` **or** `misconception_until ≤ now`, the one with the smallest (effective due, item id). Otherwise the oldest new MCQ. Otherwise `nothing_due`.
- **`category`:** `"misconception"` when the chosen card's `misconception_until` is set (an open misconception), `"review"` otherwise, `"new"` for new items.
- **`progress.planned`:** done + cards due by effective due date + new. `done` stays "solo answers since UTC midnight" (D-30).

**`POST /api/review/answer`** (`reviewAnswerRequestSchema` / `reviewAnswerResponseSchema`):

- `result.misconception` (`{ your_answer, correct_answer, citation }`) is present exactly when the recorded review is solo ∧ Sure ∧ wrong, including on an idempotent replay.
- `result.next_due_at` / `scheduled_days` follow DD-12. They are unchanged for every answer that is not a misconception.

**Dev and E2E only, not part of the contract:**

- Request header `x-review-clock-offset-ms: <integer>` shifts the server clock of both review routes by that many milliseconds. It is honoured only when `NODE_ENV !== "production"` **and** `REVIEW_TEST_CLOCK === "1"`.
- When it was honoured, the response carries `x-review-clock: offset`.

### 4.6 The latency median, precisely

```ts
// latencyMediansFromDb(db, cfg).medianMs({ userId, itemType, excludeReviewId })
const rows = await db.reviewLog.findMany({
  where: {
    userId,
    context: "solo", // duels never count (R1.2)
    latencyMs: { lte: cfg.maxMs }, // cap BEFORE taking the window (as 05 §4's SQL)
    id: { not: excludeReviewId }, // never its own sample, even on a replay (R1.2)
    item: { type: itemType },
  },
  orderBy: [{ reviewedAt: "desc" }, { id: "desc" }], // id breaks timestamp ties deterministically
  take: cfg.window,
  select: { latencyMs: true },
});
return rows.length >= cfg.minSamples ? median(rows.map((row) => row.latencyMs)) : null;
```

- This is the same as 05 §4's SQL plus two extras: an explicit exclusion of the current id, and a tie-break.
- It is typed: no raw SQL and no enum casts.
- It walks the index `(user_id, reviewed_at)` backwards and stops after `window` rows.
- Every solo outcome counts, right or wrong and at any confidence (D-26). Reviews of retired items still count: the sample measures the user, not the item.

### 4.7 "Start of the next local day", precisely

**Definition.** `startOfNextLocalDay(at, zone)` is the first instant `r > at` whose calendar date in `zone` is later than `at`'s date. Consequences:

- `at` = 23:59:59.999 local gives 1 ms later.
- `at` exactly at local midnight gives 24 hours later. A day has just started, so the next one is tomorrow; the result is never `at` itself.
- When DST skips local midnight, the result is the first instant of the new date (01:00 local).

**Algorithm (DD-2).**

- Binary search over `(at, at + 48 h]` for the first millisecond whose local date is later than `at`'s.
- Local dates are read through a per-zone cached `Intl.DateTimeFormat` (`formatToParts`, numeric year / month / day).
- Invariant: `date(lo) ≤ today < date(hi)`. The search takes about 28 steps and does no offset arithmetic.
- Local dates only move forward in every real zone, so the answer is unique. It is called only for _Sure + wrong_ answers and during rebuild or check, so the cost (tens of µs) does not matter.

**Why not reuse `packages/llm/src/day.ts`:**

1. `packages/revision` must not depend on `@repo/llm`.
2. Its two-pass offset correction is wrong when DST skips midnight. Reproduced on 2026-11-18:
   - `startOfLocalDay(2026-09-06T13:00Z, "America/Santiago")` returns `2026-09-06T03:00Z`, which is **23:00 the previous day**.
   - Havana on 2026-03-08 gives the same error.

   Built on it, the override would land an hour _before_ midnight, on the same day. This is reported to Anurag, not fixed here (DD-15).

**Test vectors.** All 18 were checked on 2026-11-18 against an independent oracle (a brute-force search, ICU 78.3 / tz 2026c):

| Zone             | `at` (UTC)                 | `at` local          | Expected (UTC)             | Expected local     | Why                                   |
| ---------------- | -------------------------- | ------------------- | -------------------------- | ------------------ | ------------------------------------- |
| Asia/Kolkata     | `2026-11-18T15:30:00.000Z` | 18 Nov 21:00        | `2026-11-18T18:30:00.000Z` | 19 Nov 00:00       | the 21:00 mistake (R2.5)              |
| Asia/Kolkata     | `2026-11-18T18:29:59.999Z` | 18 Nov 23:59:59.999 | `2026-11-18T18:30:00.000Z` | 19 Nov 00:00       | 1 ms before midnight                  |
| Asia/Kolkata     | `2026-11-18T18:30:00.000Z` | 19 Nov 00:00        | `2026-11-19T18:30:00.000Z` | 20 Nov 00:00       | exactly midnight: not itself          |
| Asia/Kolkata     | `2026-11-18T20:00:00.000Z` | 19 Nov 01:30        | `2026-11-19T18:30:00.000Z` | 20 Nov 00:00       | UTC date still 18 Nov                 |
| Asia/Kolkata     | `2026-11-18T23:59:59.999Z` | 19 Nov 05:29:59.999 | `2026-11-19T18:30:00.000Z` | 20 Nov 00:00       | just before UTC midnight              |
| Asia/Kolkata     | `2026-11-19T00:00:00.000Z` | 19 Nov 05:30        | `2026-11-19T18:30:00.000Z` | 20 Nov 00:00       | exactly UTC midnight changes nothing  |
| Asia/Kolkata     | `2026-12-31T18:00:00.000Z` | 31 Dec 23:30        | `2026-12-31T18:30:00.000Z` | 1 Jan 2027 00:00   | year rollover                         |
| Asia/Kolkata     | `2027-02-28T10:00:00.000Z` | 28 Feb 15:30        | `2027-02-28T18:30:00.000Z` | 1 Mar 00:00        | non-leap February                     |
| Asia/Kolkata     | `2028-02-28T10:00:00.000Z` | 28 Feb 15:30        | `2028-02-28T18:30:00.000Z` | 29 Feb 00:00       | leap February                         |
| UTC              | `2026-11-18T23:59:59.999Z` | 18 Nov 23:59:59.999 | `2026-11-19T00:00:00.000Z` | 19 Nov 00:00       | UTC zone, 1 ms before                 |
| UTC              | `2026-11-19T00:00:00.000Z` | 19 Nov 00:00        | `2026-11-20T00:00:00.000Z` | 20 Nov 00:00       | UTC zone, exactly midnight            |
| Asia/Kathmandu   | `2026-11-18T18:14:59.999Z` | 18 Nov 23:59:59.999 | `2026-11-18T18:15:00.000Z` | 19 Nov 00:00       | +05:45 offset                         |
| America/New_York | `2026-10-31T22:00:00.000Z` | 31 Oct 18:00 EDT    | `2026-11-01T04:00:00.000Z` | 1 Nov 00:00 EDT    | the day that ends DST                 |
| America/New_York | `2026-11-01T15:00:00.000Z` | 1 Nov 10:00 EST     | `2026-11-02T05:00:00.000Z` | 2 Nov 00:00 EST    | a 25-hour day                         |
| America/Santiago | `2026-09-06T01:00:00.000Z` | 5 Sep 21:00 (−04)   | `2026-09-06T04:00:00.000Z` | 6 Sep 01:00 (−03)  | midnight skipped by DST               |
| America/Santiago | `2026-04-04T23:00:00.000Z` | 4 Apr 20:00 (−03)   | `2026-04-05T04:00:00.000Z` | 5 Apr 00:00 (−04)  | falls back at 24:00                   |
| America/Havana   | `2026-03-08T02:00:00.000Z` | 7 Mar 21:00 (−05)   | `2026-03-08T05:00:00.000Z` | 8 Mar 01:00 (−04)  | midnight skipped by DST               |
| Asia/Beirut      | `2026-03-28T19:00:00.000Z` | 28 Mar 21:00 (+02)  | `2026-03-28T22:00:00.000Z` | 29 Mar 01:00 (+03) | midnight skipped by DST (east of UTC) |

---

## 5. File and directory structure

`A` = added, `M` = modified.

```
packages/revision/src/
├── config.ts                       M  latency thresholds, cache TTL and size, DEFAULT_TIME_ZONE
├── time.ts                         A  startOfNextLocalDay(), resolveTimeZone()
├── time.test.ts                    A  §4.7 vectors + seeded sweep across zones
├── misconception.ts                A  isMisconception(), misconceptionUntilAfter(), effectiveDueAt()
├── misconception.test.ts           A
├── settings.ts                     A  userTimeZone(db, userId)
├── index.ts                        M  exports for the web app and tests
├── grading/
│   ├── mapping.ts                  M  LatencyConfig, GradingConfig.latency, speedMatters()
│   ├── mapping.test.ts             M  fast / slow / no-median rows, speed-gate check
│   ├── latency.ts                  A  median(), latencyMediansFromDb(), cachedLatencyMedians()
│   ├── latency.test.ts             A  median maths, cache behaviour (fake source and times)
│   └── latency.int.test.ts         A  query semantics on Postgres
├── record/
│   ├── recordReview.ts             M  median and override wiring, outcome.misconceptionUntil
│   └── recordReview.int.test.ts    M  latency suite (AC4), misconception suite (AC2, AC3), zones
├── review/
│   ├── present.ts                  M  pick-up by effective due date, category, progress
│   ├── answer.ts                   M  next_due_at / scheduled_days (DD-12)
│   └── review.int.test.ts          M  pick-up and response tests
├── rebuild/
│   ├── replay.ts                   M  rebuild and check derive misconception_until (I4)
│   └── replay.int.test.ts          M  random histories with Sure + wrong, zones and Easy (AC6)
└── test/
    └── seed.ts                     M  helpers: item of a given type, review_log fixture rows, a zone row

apps/web/
├── lib/review-engine.ts            A  latencyMedians() (process-wide cache), reviewClock(request)
├── lib/review-engine.test.ts       A  test-clock gating
├── app/api/review/answer/route.ts  M  cached medians + reviewClock
├── app/api/review/next/route.ts    M  reviewClock
├── playwright.config.mts           M  webServer.env REVIEW_TEST_CLOCK=1
└── e2e/review.e2e.mts              M  new test: Sure + wrong comes back at the next local midnight (AC7)

packages/docs/                      (versioned, committed)
├── README.md                       M  packages/revision row: latency-relative grading, misconception override
└── task-distribution.md            M  Phase 3: tick "Fast vs slow" and "Misconception override"

packages/docs/revision-engine/               (local notes, gitignored: edited, never committed)
├── 11-decisions.md                 M  D-36 note; D-37 onwards for the approved §6 decisions
├── 05-review-pipeline.md           M  §4, §6.2, §8.2 notes
└── 03-data-model.md                M  §6: zone used at rebuild time; I4 now checked

packages/docs/features/vs1-misconception-latency/     (local notes, gitignored)
└── IMPLEMENTATION_PLAN.md          A  this plan; decision statuses updated as they are confirmed
```

**Not touched:** `packages/db` (schema, migrations), `packages/contracts`, `packages/scheduler`, `packages/llm`.

---

## 6. Design decisions (recommended, confirmed per subtask)

| #     | Decision                                              | Recommended                                                                                                                                                                                 | Rejected alternatives and why                                                                                                                                     | Confirm in |
| ----- | ----------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------- |
| DD-1  | Where the local-day helper lives                      | Its own pure module, `packages/revision/src/time.ts` (where 10 §1 Phase 3 puts it)                                                                                                          | Reuse `@repo/llm` (wrong layering, DST bug); a new shared package (cross-owner refactor, out of scope); a date library (a dependency for about 20 lines)          | 1.2        |
| DD-2  | Algorithm                                             | Binary search for the first millisecond with a later local date; cached formatters                                                                                                          | Offset arithmetic (the llm bug shows how it fails); offset fast path plus fallback (more code for a function that is rarely called)                               | 1.2        |
| DD-3  | Missing or invalid zone                               | `DEFAULT_TIME_ZONE`, through one resolver used by the live path, rebuild and check                                                                                                          | Throw: a review must never fail because of a settings value, and one resolver keeps I4 consistent                                                                 | 1.2 / 3.1  |
| DD-4  | How the median is computed                            | Prisma `findMany` (filter, order, take) plus `median()` in TS; explicit `id ≠ current`; `(reviewed_at, id)` order                                                                           | `$queryRaw` with `percentile_cont`: same result, but untyped, needs enum casts, and is harder to unit-test                                                        | 2.1        |
| DD-5  | Cap or window first                                   | Drop latencies over 120 s, **then** take the newest 50 (05 §4's SQL)                                                                                                                        | Take 50, then drop: the sample shrinks after idle tabs                                                                                                            | 2.1        |
| DD-6  | When to query the median                              | Only when `speedMatters()` (solo ∧ Sure ∧ correct). A check pins that `mapGrade` ignores the median everywhere else                                                                         | Every solo answer (05 §7.2): the same grades with more queries                                                                                                    | 1.1 / 2.2  |
| DD-7  | Where grade and override are computed                 | Before the transaction (pure work plus reads); writes inside                                                                                                                                | Inside the transaction: holds the per-card lock across extra queries                                                                                              | 2.2 / 3.1  |
| DD-8  | Median cache                                          | Optional `medians` dependency, **uncached by default**. The web app shares one cache per process; the TTL runs on the injected clock; only valid medians are cached; size-capped            | A module-global cache inside revision (hidden state that leaks between tests); caching `null` (a user who reaches 10 samples would wait up to 5 min for Easy)     | 2.3        |
| DD-9  | Zone used by rebuild and check                        | The user's zone **at rebuild time**                                                                                                                                                         | The zone at review time: there is no column for it, and adding one is a schema change                                                                             | 3.2        |
| DD-10 | `GET /next` pick-up                                   | Two indexed `findFirst` queries; keep the smaller (effective due, item id)                                                                                                                  | One `$queryRaw` with `LEAST()`: would re-implement `itemsReadableBy` in SQL (03 §7.1 forbids a second definition). Fetch everything due and sort in TS: unbounded | 3.3        |
| DD-11 | Category when `misconception_until` is set            | `"misconception"`, even if the card was picked by its `due_at` (a 25-hour day can put `due_at` first)                                                                                       | Only when the override is what made it due: the flag means "open misconception" (05 §6.2)                                                                         | 3.3        |
| DD-12 | `next_due_at` / `scheduled_days` after _Sure + wrong_ | `next_due_at` = effective due date; `scheduled_days = max(1, round(days to it))`, so the UI says "Next review **tomorrow**". Same shape; non-misconception answers unchanged                | Keep the scheduler's `due_at`: a mature card would show "in 4 days" for an item that returns tomorrow                                                             | 3.4        |
| DD-13 | A duel after _Sure + wrong_                           | Clears the flag, as D-13 says ("any other later review")                                                                                                                                    | Keep it until a solo review: contradicts D-13 and I4                                                                                                              | 3.1        |
| DD-14 | E2E clock                                             | A request header carrying an offset, honoured only with `REVIEW_TEST_CLOCK=1` and never when `NODE_ENV=production`; the response echoes a header so the test fails clearly if it is missing | Rewrite DB timestamps (breaks append-only and I2); a frozen-clock env variable (one value for the whole server, no per-test control); `page.clock` (browser only) | 4.1        |
| DD-15 | The llm `startOfLocalDay` bug                         | Report it to Anurag with the reproduction above; don't touch `packages/llm`                                                                                                                 | Fix it in this PR: not our package or scope                                                                                                                       | 1.2        |

---

## 7. Edge cases

| #   | Case                                                                | Behaviour                                                                                                                                    | Proven in        |
| --- | ------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| E1  | Mistake at exactly local midnight                                   | Override = the next midnight, 24 h later; never the review instant itself                                                                    | 1.2              |
| E2  | Mistake at 23:59:59.999 local                                       | Override 1 ms later                                                                                                                          | 1.2              |
| E3  | IST user between 00:00 and 05:29 (UTC date still the previous day)  | The next **IST** midnight, not the next UTC midnight                                                                                         | 1.2, 3.1         |
| E4  | DST skips midnight (Santiago Sep, Havana Mar, Beirut Mar)           | The first instant of the new date (01:00 local)                                                                                              | 1.2              |
| E5  | 25-hour day: `due_at` (+24 h) can come before `misconception_until` | Effective due = `due_at`; category still `"misconception"`                                                                                   | 1.3, 3.3         |
| E6  | Fresh card _Sure + wrong_ at 21:00                                  | `due_at` = 21:00 tomorrow (untouched); override = 00:00 tomorrow. Same local date, 21 h earlier in the day, so it is offered from midnight   | 3.1, 3.3         |
| E7  | No `revision_settings` row                                          | `Asia/Kolkata`; still no row afterwards                                                                                                      | 3.1              |
| E8  | Unknown zone string in the row                                      | `Asia/Kolkata`, on the live path and in replay alike                                                                                         | 1.2, 3.1         |
| E9  | User changes zone after a _Sure + wrong_ (no settings UI yet)       | The stored value keeps the old zone; check reports I4; `engine:rebuild` re-derives it. A future settings write should rebuild open overrides | 3.2 (documented) |
| E10 | A second _Sure + wrong_ before the retest                           | Re-set from the newer review                                                                                                                 | 3.1              |
| E11 | A duel after _Sure + wrong_                                         | Cleared (DD-13). A duel never sets it                                                                                                        | 3.1              |
| E12 | Double submit (idempotent replay)                                   | Nothing written; the same misconception block; the outcome reports the stored override                                                       | 3.1, 3.4         |
| E13 | Second tab within 30 s                                              | 409, as today; nothing written                                                                                                               | existing         |
| E14 | 9 valid samples, then 10                                            | No median (Good), then a median                                                                                                              | 2.1, 2.2         |
| E15 | `latency == fastRatio × median`                                     | Fast (inclusive), so Easy                                                                                                                    | 1.1              |
| E16 | Latency over 120 s                                                  | Not a sample and not counted toward the 10; still logged raw                                                                                 | 2.1, 2.2         |
| E17 | Even sample count                                                   | The mean of the two middle values (= `percentile_cont(0.5)`)                                                                                 | 2.1              |
| E18 | Equal `reviewed_at`                                                 | `(reviewed_at, id) DESC` tie-break, so deterministic                                                                                         | 2.1              |
| E19 | Client claims 0 ms (clamped, D-32)                                  | A valid sample and "fast". Under-claiming is accepted on purpose                                                                             | documented       |
| E20 | Median cache                                                        | At most 5 min stale; `null` never cached; a clock that moves backwards counts as stale                                                       | 2.3              |
| E21 | Override passed, but the item was retired or access revoked         | Not offered (both queries keep the readable, live filter)                                                                                    | 3.3              |
| E22 | Equal effective due dates                                           | Item id ascending                                                                                                                            | 3.3              |
| E23 | Rows written before VS1 whose latest review is _Sure + wrong_       | `NULL` until `engine:rebuild` (rollout step); `engine:check` reports them as I4 until then                                                   | §11              |
| E24 | Replay order vs write order                                         | I4 uses the last row in `(reviewed_at, id)` order, the same assumption I2 already makes                                                      | 3.2              |

---

## 8. Phased implementation roadmap

Strictly one subtask at a time, in this order. Each subtask ends green on its **Verify** line before the next starts.

```mermaid
flowchart LR
  S01["0.1 baseline"] --> S11["1.1 config + speed gate"]
  S11 --> S12["1.2 local day"]
  S12 --> S13["1.3 misconception rules"]
  S11 --> S21["2.1 median source"]
  S21 --> S22["2.2 recordReview uses median"]
  S22 --> S23["2.3 cache + web wiring"]
  S13 --> S31["3.1 recordReview writes override"]
  S22 --> S31
  S31 --> S32["3.2 rebuild + check (I4)"]
  S31 --> S33["3.3 GET /next"]
  S31 --> S34["3.4 answer response"]
  S23 --> S41["4.1 test clock + Playwright"]
  S33 --> S41
  S34 --> S41
  S32 --> S42["4.2 docs + final verification"]
  S41 --> S42
```

Commands used below:

- `check` = `npm run check` (lint, typecheck, unit tests, Prettier).
- `int` = `npm run test:integration --workspace @repo/revision` (needs `npm run infra:up`).
- `e2e` = `npm run test:e2e` (needs a migrated dev DB, `apps/web/.env.local`, and port 3000).

### Phase 0 — Baseline

#### 0.1 Branch and baseline

- **Goal:** a known starting point.
- **Steps:**
  1. Branch `feat/vs1-misconception-latency` from `master` (`cf87f97`).
  2. `npm run infra:up`, `npm run db:migrate`.
  3. Run `check`, `npm run test:integration`, `e2e` and `npm run engine:check`. Record the results.
- **Done when:** results are recorded, and any pre-existing failure is listed and agreed as not ours. No code.

### Phase 1 — Pure foundations (no database)

#### 1.1 Grading config and the speed gate — R1.3, R1.4, R1.5, AC1

- **Depends on:** 0.1
- **Files:** `config.ts`, `grading/mapping.ts`, `grading/mapping.test.ts`, `index.ts`. Also the integration tests that build `grading: { fastRatio: 1 }` inline (`recordReview.int.test.ts`, `replay.int.test.ts`); switch them to `DEFAULT_GRADING`.
- **Build:**
  - Add `LatencyConfig` and `GradingConfig.latency`.
  - Extend `DEFAULT_GRADING` and add the constants exactly as §4.3.
  - `mapGrade(s, cfg: Pick<GradingConfig, "fastRatio">)` keeps the same rules.
  - Add `speedMatters()`.
  - `recordReview` still passes `medianMs: null`, so there is no behaviour change yet.
- **Tests:**
  - The nine §5.1 rows stay.
  - Add explicit rows: _Sure · correct · fast → Easy_, _slow → Good_, _no valid median → Good_. Keep the boundary `latency == median` and `fastRatio 0.8`.
  - Exhaustive gate check over context × confidence × correct × median {null, 1, 10 000, 10⁹} × latency {null, 0, 5 000, 20 000}: wherever `speedMatters()` is false, the result does not depend on median or latency.
- **Verify:** `check`.
- **Done when:** green, with the config shape final.

#### 1.2 `startOfNextLocalDay` — R3.1, R2.5, AC5 (also DD-1, DD-2, DD-3, DD-15)

- **Depends on:** 1.1 (`DEFAULT_TIME_ZONE`)
- **Files:** `time.ts` (A), `time.test.ts` (A), `index.ts`.
- **Build:**
  - `startOfNextLocalDay` per §4.7, with a module-level `Map<zone, Intl.DateTimeFormat>`.
  - `resolveTimeZone`: building the formatter validates the zone; on a `RangeError`, fall back to the default.
- **Tests:**
  - All 18 vectors in §4.7.
  - A seeded sweep: at least 2 000 random instants in 2026–2030 × zones [`Asia/Kolkata`, `UTC`, `Asia/Kathmandu`, `America/New_York`, `America/Santiago`, `America/Havana`, `Asia/Beirut`, `Australia/Lord_Howe`, `Pacific/Chatham`, `Pacific/Kiritimati`, `Pacific/Pago_Pago`]. The result `r` satisfies: `r > at`; `localDate(r) > localDate(at)`; `localDate(r − 1 ms) == localDate(at)`; `r − at ≤ 48 h`. Print the seed on failure.
  - `resolveTimeZone`: `null`, `undefined`, `""` and `"Not/AZone"` give `Asia/Kolkata`; `"UTC"` and `"America/New_York"` are kept.
- **Verify:** `check` (the unit layer stays fast).
- **Done when:** green. Separately, the DST reproduction is sent to Anurag (DD-15).

#### 1.3 Misconception rules — R2.1–R2.4 (pure part)

- **Depends on:** 1.2
- **Files:** `misconception.ts` (A), `misconception.test.ts` (A), `index.ts`.
- **Build:** `isMisconception`, `misconceptionUntilAfter`, `effectiveDueAt` per §4.4.
- **Tests:**
  - Predicate truth table: solo / duel × 3 confidences + null × correct. A duel is never a misconception, even with a confidence.
  - `isMisconception(s) === mapGrade(s).misconception` for every signal combination.
  - `misconceptionUntilAfter` at 21:00 IST gives `2026-11-18T18:30Z`, and `null` for every non-misconception.
  - `effectiveDueAt` cases: no override gives `due_at`; an earlier override gives the override; a later override (25-hour day) gives `due_at`.
- **Verify:** `check`.

### Phase 2 — Latency-relative grading

#### 2.1 Median source — R1.1, R1.2, R1.5 (DD-4, DD-5)

- **Depends on:** 1.1
- **Files:** `grading/latency.ts` (A), `grading/latency.test.ts` (A), `grading/latency.int.test.ts` (A), `test/seed.ts` (M).
- **Build:** `median()`, and `latencyMediansFromDb()` exactly as §4.6.
- **Tests (int):** fixture `review_log` rows inserted directly, for precise control. Use a small injected config where useful (e.g. window 5, minSamples 3).
  - Fewer than `minSamples` gives `null`; exactly `minSamples` gives a value.
  - Over `maxMs` is excluded **before** the window.
  - Only the newest `window` rows count.
  - Ignored: duel rows, other item types, other users, and the row whose id = `excludeReviewId`.
  - Equal `reviewed_at` is broken by `id`.
  - An even count gives the mean of the two middle values. Latency 0 counts.
- **Tests (unit):** odd and even medians; the input array is not mutated.
- **Verify:** `check`, `int`.

#### 2.2 `recordReview` uses the median — R1.1–R1.4, R1.6, AC4 (DD-6, DD-7)

- **Depends on:** 2.1
- **Files:** `record/recordReview.ts`, `record/recordReview.int.test.ts`.
- **Build:**
  - `medians` is an optional dependency. The default is `latencyMediansFromDb(deps.db, deps.grading.latency)`.
  - Compute the grade before the transaction. Query the median only when `speedMatters()`, with `excludeReviewId = input.reviewId` and `now`.
  - The idempotency check, the 30 s guard and the writes are unchanged.
- **Tests (int):** these go through `recordReview` with the uncached default. The median is per (user, item type), not per item. Seed either several MCQs for one user, or one MCQ answered repeatedly with the clock moved ≥ 31 s each time.
  - 10 prior solo answers at 10 000 ms: _Sure + correct_ at 9 000 ms is **Easy**, at 11 000 ms is **Good**.
  - 9 prior: **Good** even at 1 ms.
  - Prior 5 × 8 000 + 5 × 12 000 (median 10 000): 10 500 ms is **Good**. If the current review counted, the median would be 10 500 and the answer would be Easy. This proves the current review is excluded.
  - Plus 10 duel answers at 1 000 ms: 9 000 ms is still **Easy**. If duels counted, the median would be 4 500 and the answer would be Good.
  - A solo answer at 200 000 ms does not count toward the 10.
  - _Think so + correct_ stays **Hard** at any speed.
  - The existing first-review test still expects grade 3.
- **Verify:** `check`, `int`.

#### 2.3 Median cache and web wiring — R1.6 (DD-8)

- **Depends on:** 2.2
- **Files:** `grading/latency.ts` (`cachedLatencyMedians`), `grading/latency.test.ts`, `apps/web/lib/review-engine.ts` (A, `latencyMedians()` only for now), `apps/web/app/api/review/answer/route.ts`, `index.ts`.
- **Before editing a route:** read `apps/web/AGENTS.md` and the relevant guide under `node_modules/next/dist/docs/`.
- **Build:**
  - The cache key is `` `${userId}:${itemType}` `` and only non-null medians are stored.
  - An entry is fresh while `0 ≤ now − computedAt < ttlMs`, where `now` comes from the query, i.e. the injected clock. When `maxEntries` is reached, the oldest entry is evicted.
  - The web app keeps one instance on `globalThis`, like `getDb()`, built from `DEFAULT_GRADING.latency`, `LATENCY_MEDIAN_CACHE_TTL_MS` and `LATENCY_MEDIAN_CACHE_MAX_ENTRIES`. The answer route passes it as `medians`.
- **Tests (unit, fake source and fake times):**
  - A hit within the TTL means one source call; after the TTL, a miss.
  - `now < computedAt` is a miss.
  - `null` is not cached.
  - Keys are separate per user and per type.
  - Eviction at `maxEntries`.
- **Verify:** `check` (includes the web typecheck).

### Phase 3 — Misconception override, end to end

#### 3.1 `recordReview` writes the override — R2.1–R2.5, R3.2, AC2, AC3 (DD-3, DD-7, DD-13)

- **Depends on:** 1.3, 2.2
- **Files:** `settings.ts` (A), `record/recordReview.ts`, `record/recordReview.int.test.ts`, `index.ts`.
- **Build:**
  - `userTimeZone()` returns `resolveTimeZone(row?.timezone)` and creates no row.
  - Read the zone only when `isMisconception()`. Write `misconceptionUntil = startOfNextLocalDay(now, zone)`, or `null` otherwise.
  - `ReviewOutcome.misconceptionUntil`.
  - On the replay branch, use `isMisconception(prior)` and return the stored `misconceptionUntil`.
  - Update the existing `toEqual` expectations with `misconceptionUntil: null`.
- **Tests (int):**
  - **AC2 golden:**
    - Seed `card_state` with 04 §6.4's state: `{ kind: "fsrs", difficulty: 5, stability: 100, last_review_at: T − 100 d, due_at: T, reps: 5, lapses: 0, scheduled_days: 100 }`, T = `2026-11-18T15:30Z` (21:00 IST).
    - _Sure + wrong_ at T gives grade 1, `due_at = 2026-11-22T15:30Z` (FSRS 4 days, untouched) and `misconception_until = 2026-11-18T18:30Z` (next IST midnight). `effectiveDueAt` = the override.
    - Seeding `card_state` directly is intentional: this synthetic card has no log, and the I2 tests filter by their own user ids.
  - **Fresh card at 21:00 IST:** `due_at` = T + 1 day; override = 00:00 IST the same next date (E6).
  - **AC3:** the next review with _Think so + correct_ gives `NULL`; so does _Sure + correct_; so does a duel, right or wrong; a second _Sure + wrong_ re-sets it from the newer review.
  - A duel never sets it (a duel wrong on a fresh card gives `NULL`).
  - **Zones:**
    - A row with `UTC` gives the next UTC midnight; a row with `America/New_York` across its DST day.
    - No row gives IST, and there is still no row afterwards.
    - An invalid zone in the row gives IST.
  - **Replay:** a double submit of a _Sure + wrong_ gives the same outcome and writes nothing.
  - **Default drift guard:** a `revision_settings` row created without `timezone` reads back `DEFAULT_TIME_ZONE`.
- **Verify:** `check`, `int`.
- **Note:** land 3.2 next, before running any rebuild. Until 3.2, rebuild would reset these overrides to `NULL`.

#### 3.2 Rebuild and check derive the override (I4) — R5.1, R5.2, AC6 (DD-9)

- **Depends on:** 3.1
- **Files:** `rebuild/replay.ts`, `rebuild/replay.int.test.ts`.
- **Build:**
  - `logOf` also selects `context`, `confidence` and `correct`, and returns the latest row.
  - `rebuildCardState` reads the zone once per user and passes it into `rebuildCard`. `rebuildCard` writes `misconceptionUntilAfter(latest, zone)` and compares it in "unchanged" (a null-safe time comparison).
  - `checkCardState` caches zones per user for the run. `checkCard` returns _"misconception_until differs from the latest review"_ on an I4 mismatch.
  - Grades stay the logged ones.
- **Tests (int):** random histories with seeded mulberry32. The seed is in the test title and printed on failure.
  - At least 12 users across zones {no row, `UTC`, `America/New_York`, `America/Santiago`, `Asia/Kathmandu`}.
  - 12–20 answers per card, mixing sure-right, sure-wrong, think_so-right, no_idea-wrong, duel-right and duel-wrong.
  - Latencies of 2–30 s, sometimes 200 s.
  - Reviews 1–20 days apart at random minutes of the day, so some cross the IST/UTC date line; always ≥ 31 s apart.
  - At least a quarter of the histories end with sure-wrong.
- **Assertions:**
  - (a) `checkCardState` finds no mismatch for these users.
  - (b) `rebuildCardState` reports `changed: 0` for each of them, and the rows deep-equal the live rows (rebuild == live).
  - (c) The run produced at least one Easy and at least one non-null override, so the generator exercised both paths.
  - (d) A hand-edited `misconception_until` is reported with the I4 message, and a rebuild repairs it.
  - (e) The existing tests stay green (placeholder → FSRS still gives `NULL` for a history that ends in sure-right).
- **Verify:** `check`, `int`, then on the dev DB `npm run engine:rebuild` followed by `npm run engine:check` (clean).

#### 3.3 `GET /api/review/next` respects the override — R4.1 (DD-10, DD-11)

- **Depends on:** 3.1
- **Files:** `review/present.ts`, `review/review.int.test.ts`.
- **Build:**
  - The two queries of §3.3, both under `item: reviewableBy(userId)`. Keep the smaller (`effectiveDueAt`, item id).
  - Category per DD-11.
  - New items only when neither query returns a card.
  - `progressToday`'s due count uses `OR: [{ dueAt ≤ now }, { misconceptionUntil ≤ now }]`.
- **Tests (int):** through `answerReview` and `presentNext` with injected clocks.
  - _Sure + wrong_ at 21:00 IST on a new card: at 23:59:59.999 IST, `nothing_due`; at exactly 00:00 IST, offered with `category: "misconception"`.
  - The S 100 card is offered the next local day, although its `due_at` is 4 days away.
  - Of two cards, the earlier effective due date wins, in both directions: override-due vs FSRS-due.
  - A passed override on a retired item, or one the user can no longer read, is not offered.
  - `progress.planned` counts the override-due card.
  - After the retest (any non-misconception answer), the card is not offered again until its FSRS `due_at`.
- **Verify:** `check`, `int`.

#### 3.4 Answer response — R6.1 (DD-12)

- **Depends on:** 3.1
- **Files:** `review/answer.ts`, `review/review.int.test.ts`.
- **Build:**
  - The misconception block stays byte-for-byte the same.
  - If DD-12 is approved: `next_due_at = effectiveDueAt(outcome)` and `scheduled_days = max(1, round(daysBetween(next_due_at, now)))`.
- **Tests (int):**
  - _Sure + wrong_ returns `misconception { your_answer: "Ribosome", correct_answer: "Mitochondrion", citation }`, and the response parses with the unchanged contract.
  - The S 100 card gives `next_due_at` = next local midnight and `scheduled_days = 1`.
  - Good on a new card still gives +3 days and `scheduled_days 3` (existing test unchanged).
  - An idempotent replay of a _Sure + wrong_ returns the block again.
- **Verify:** `check`, `int`.

### Phase 4 — End to end, docs, release

#### 4.1 Test clock and Playwright — AC7 (DD-14)

- **Depends on:** 2.3, 3.3, 3.4
- **Files:** `apps/web/lib/review-engine.ts` (`reviewClock`), `apps/web/lib/review-engine.test.ts` (A), both review routes, `apps/web/playwright.config.mts`, `apps/web/e2e/review.e2e.mts`.
- **Build:**
  - `reviewClock(request)` returns `systemClock` unless `NODE_ENV !== "production"`, `REVIEW_TEST_CLOCK === "1"` and the header is a safe integer. In that case it returns `{ now: () => new Date(Date.now() + offset) }`, and the route sets `x-review-clock: offset`. Both routes take `request: Request`.
  - `playwright.config.mts`: `webServer.env: { REVIEW_TEST_CLOCK: "1" }`. A reused local dev server needs `REVIEW_TEST_CLOCK=1` in `apps/web/.env.local`; document this.
  - Read the Next.js docs first (`apps/web/AGENTS.md`).
- **Unit tests:** ignored in production even with the flag set; ignored without the flag; ignores a malformed header; shifts the clock with the flag.
- **E2E test, "a confident wrong answer comes back at the start of the next local day":**
  1. Sign up. There is no `revision_settings` row, so the zone is IST.
  2. Seed the MCQ and answer _Sure + wrong_.
  3. Read `review_log.reviewedAt` and `card_state.misconceptionUntil`. Assert the override equals the next IST midnight, computed independently in the test: IST has no DST, so the next multiple of a day after shifting by +5:30.
  4. "Next question" shows "Nothing to review right now".
  5. Set the offset to 1 min **before** the override and reload: still nothing.
  6. Set it to 1 min **after** and reload: the same prompt is shown, labelled "Retest", and the response carried `x-review-clock: offset`. Offsets are computed from `Date.now()` right before each reload.
  7. The two existing tests are unchanged.
- **Verify:** `e2e` (3 tests pass), `check`.

#### 4.2 Docs, decisions, final verification — R5.3

- **Depends on:** all.
- **Files, versioned (committed with this subtask):**
  - `packages/docs/README.md`: the `packages/revision` row also says that _Sure + correct_ is graded _Easy_ / _Good_ against the user's median latency per item type, that a solo _Sure + wrong_ comes back from the next local midnight (`misconception_until`, picked up by `GET /api/review/next`), and that the consistency check now covers I4.
  - `packages/docs/task-distribution.md`, Phase 3: tick "Fast vs slow" and "Misconception override".
- **Files, local notes (`docs/` is gitignored, so edit them but don't stage them):**
  - `packages/docs/revision-engine/11-decisions.md`: replace D-36's last sentence (proposed text below) and add D-37 onwards for the §6 decisions as approved.
  - `packages/docs/revision-engine/05-review-pipeline.md`:
    - §4: the explicit id exclusion, the tie-break, the lazy query, and the web-only cache that stores valid medians only.
    - §6.2: a fresh card is offered from local midnight, the same local date as FSRS's +1 day but earlier in the day; the zone is resolved by `userTimeZone`.
    - §8.2: the `next_due_at` meaning, if DD-12 is approved.
  - `packages/docs/revision-engine/03-data-model.md` §6: the zone used is the user's zone at rebuild time, and I4 is now checked.
  - This plan: mark each §6 decision with what was decided.
  - Optional: a VS1 section in `packages/docs/learning/record-review/README.md` (Hinglish).
- **Proposed D-36 ending:** "Rebuilt rows get `updated_at` = the last `reviewed_at` and, since VS1, `misconception_until` = `startOfNextLocalDay(last.reviewed_at, the user's zone)` when the last review is solo _Sure + wrong_, else `NULL`. They are derived by the same function `recordReview()` uses, so I2 and I4 hold either way. The zone is the user's zone at rebuild time."
- **Final verification:**
  1. `npm run check`.
  2. `npm run test:integration` (all packages).
  3. `npm run test:e2e`.
  4. On the dev DB: `npm run engine:rebuild`, then `npm run engine:check`.
  5. Manual smoke: answering _Sure + wrong_ in the UI shows "Next review tomorrow"; with the test clock past midnight, the item returns labelled "Retest".
- **Done when:** everything is green and the §9 matrix is complete. A PR is opened only when the user says so.

---

## 9. Verification matrix

| Criterion                                            | Test (file)                                                                                 | Subtask  |
| ---------------------------------------------------- | ------------------------------------------------------------------------------------------- | -------- |
| AC1 mapping rows + fast / slow / no-median           | `grading/mapping.test.ts`                                                                   | 1.1      |
| AC2 S ≈ 100 _Sure + wrong_ due next local day        | `record/recordReview.int.test.ts` (stored values) and `review/review.int.test.ts` (offered) | 3.1, 3.3 |
| AC3 next non-_Sure + wrong_ review clears            | `record/recordReview.int.test.ts`                                                           | 3.1      |
| AC4 Easy / Good after 10+; excludes current and duel | `record/recordReview.int.test.ts`, `grading/latency.int.test.ts`                            | 2.1, 2.2 |
| AC5 IST/UTC boundary, exact midnight                 | `time.test.ts`                                                                              | 1.2      |
| AC6 random histories: rebuild == live                | `rebuild/replay.int.test.ts`                                                                | 3.2      |
| AC7 Playwright, injected clock                       | `apps/web/e2e/review.e2e.mts`                                                               | 4.1      |
| AC8 `npm run check` green                            | every subtask                                                                               | all, 4.2 |
| R1.6 cache never decides correctness                 | `grading/latency.test.ts`; all integration tests run uncached                               | 2.3      |
| R3.2 no row needed                                   | `record/recordReview.int.test.ts`, E2E (a fresh user has no row)                            | 3.1, 4.1 |
| R4.1 pick-up and category                            | `review/review.int.test.ts`                                                                 | 3.3      |
| R5.3 D-36 updated                                    | `packages/docs/revision-engine/11-decisions.md`                                             | 4.2      |
| R6.1 block unchanged                                 | `review/review.int.test.ts`                                                                 | 3.4      |

---

## 10. Risks and mitigations

| Risk                                                                                        | Mitigation                                                                                                                      |
| ------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| _Easy_ fires for most _Sure + correct_ answers (known since D-26), which inflates stability | Expected and documented. `fastRatio` is in config; tuning it is out of scope (O-9)                                              |
| Rows from before VS1 fail the I4 check                                                      | Rollout step: `engine:rebuild` once per environment, then `engine:check`                                                        |
| A zone change leaves stale overrides                                                        | Documented (E9). The check reports them and a rebuild fixes them. The future settings UI should rebuild open overrides          |
| The test clock leaks into production                                                        | Two gates (`NODE_ENV` and an explicit flag), unit-tested; the header is ignored otherwise; nothing in the contract mentions it  |
| Cached medians differ between processes                                                     | Staleness is bounded by the TTL; correctness never depends on the cache                                                         |
| The median query is slow for heavy users of a rare item type                                | It runs only for _Sure + correct_; it walks the index backwards and stops at 50 rows; the web app caches it                     |
| tz data updates between a write and a check                                                 | Live path and replay use the same runtime. A rare mismatch after an ICU upgrade is reported by the check and fixed by a rebuild |
| E2E flakiness near real midnight                                                            | Offsets are computed from `Date.now()` right before each reload, with ±60 s margins; the test never waits for real time         |
| Two "local day" implementations in the repo                                                 | Documented; the bug is reported (DD-15); consolidation is a follow-up for Anurag and Vaibhav together                           |

---

## 11. Rollout and rollback

**Rollout:**

1. Merge.
2. Deploy web. The worker and realtime are unaffected.
3. Run `npm run engine:rebuild` once per environment. It is idempotent. Cards whose latest review is _Sure + wrong_ get their override; old ones may become due at once, which is the intended meaning.
4. `npm run engine:check` is clean.

**Rollback:**

1. Revert the PR.
2. Run `npm run engine:rebuild` with the old code. It writes `NULL` overrides again, so the old I2 holds.

No data migration in either direction.

---

## 12. Conventions for the implementing session

- **Read before writing:** the files named in the subtask, the spec sections cited, and for any `apps/web` change `apps/web/AGENTS.md` plus the matching guide in `node_modules/next/dist/docs/`.
- **Time is injected.** Nothing in `packages/revision` reads the wall clock (only `systemClock` in `config.ts` does). The cache TTL uses the query's `now`.
- **Database access:** Prisma only. Raw SQL stays limited to the existing advisory lock. Access always goes through `itemsReadableBy` / `canAccessSource`.
- **Hard limits:** no changes to `packages/db` (schema, migrations), `packages/contracts`, `packages/scheduler` or `packages/llm`, and no new dependencies.
- **Style:**
  - Every exported symbol gets a short doc comment that states its rule and spec section, like the existing code. Constants live in `config.ts`.
  - Narrow DB types (`Pick<Database, "reviewLog">`), as `lockCard` and `logOf` already do.
  - Prettier width 100, the repo's ESLint config, and a clean typecheck.
- **Tests:**
  - Unit tests in `*.test.ts` (no DB); DB tests in `*.int.test.ts` (a throwaway DB per run, fresh ids per test, assertions on shared tables filtered by your own user ids).
  - Fixed instants such as `2026-11-18T15:30:00.000Z` (21:00 IST).
  - Randomised tests are seeded and print the seed.
- **Git:**
  - Work on `feat/vs1-misconception-latency`, with one conventional commit per subtask (`feat(revision): …`, `test(revision): …`, `docs: …`), each with `npm run check` green.
  - Commit, push and open the PR only when the user says so.
  - This plan lives at `packages/docs/features/vs1-misconception-latency/IMPLEMENTATION_PLAN.md`, in the gitignored local notes. If a decision changes during the work, update the plan, but never stage anything under `docs/`. Commits carry code and `packages/docs/` only.

---

## 13. Open questions to settle in review

Recommendations are in bold. Everything else in §6 can be confirmed during the subtask that needs it.

1. **DD-12.** After _Sure + wrong_, should the answer response report the effective due date ("Next review **tomorrow**") instead of the scheduler's due date ("in 4 days")? **Yes.**
2. **DD-13.** Should a duel answer after a _Sure + wrong_ clear the flag, as D-13 literally says? **Yes**, and record it as a known consequence.
3. **DD-14.** Is an env-gated offset header the right way to inject the server clock for Playwright? **Yes.**
4. **DD-8.** Should the cache store valid medians only, not `null`? **Yes.**
5. **DD-15.** Who tells Anurag about the `startOfLocalDay` DST-gap bug, and should consolidating the two "local day" helpers be a follow-up? **Vaibhav, outside this PR; yes.**
</plan>

Begin with step 1, the system overview.
