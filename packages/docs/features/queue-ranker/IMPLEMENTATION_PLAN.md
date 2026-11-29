# IMPLEMENTATION_PLAN — Daily queue: ranker, time budget, persisted session

> **Feature:** revision engine, Phase 3, pick #2 (after VS1) · **Owner:** Vaibhav · **Written:** 2026-11-18
> **Base:** `feat/vs1-misconception-latency` @ `b051964` (VS1, committed, not pushed). This work stacks on it.
> **Brief:** [REQUIREMENTS.md](REQUIREMENTS.md) · **Spec:** [06-queue-ranker.md](../../revision-engine/06-queue-ranker.md) (formulas and §9 worked examples), [10-implementation-plan.md](../../revision-engine/10-implementation-plan.md) §2 (the `queue` config block), decisions D-09, D-10, D-11, D-16, D-30 in [11-decisions.md](../../revision-engine/11-decisions.md)
> **Shape of the change:** a new `packages/revision/src/queue/` module, `GET /next` rewired onto it, two new web routes, review-screen changes, tests, docs. **No schema, migration or dependency change. One contract addition needs both developers' approval (QD-13, §13).**

## How to read this plan

- §1–§7 are the reference. §8 is the work, one subtask at a time. §9 maps acceptance criteria to tests.
- Every choice in §6 is a **recommendation**, confirmed at the start of the subtask that first needs it, then logged as D-46 onwards (VS1 used D-37–D-45).
- `docs/` (this plan, the brief, the `packages/docs/revision-engine/` spec) is gitignored local notes: edit, never stage. Versioned docs live in `packages/docs/`.

---

## 1. Requirements and acceptance

### 1.1 Requirements (IDs from the brief's sections)

| ID   | Requirement                                                                                                                                                                                     |
| ---- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Q1.1 | `cutoff` = start of the next local day (`revision_settings.timezone`, default `Asia/Kolkata`). Every "today" decision uses it                                                                   |
| Q1.2 | Old pool = **due** (seen, live, effective due < cutoff) ∪ **open misconception** (`misconception_until` < cutoff). New pool = never-reviewed, live, readable; first 200 in a fixed order        |
| Q1.3 | Exam-due pool is empty for now; the exam feature, its weight and config stay in code                                                                                                            |
| Q1.4 | MCQ only, but selection already enforces the short-answer cap (4)                                                                                                                               |
| Q2.1 | Five clamped features: `overdue` 0–10, `exam` 0 (for now), `mis` 0/1, `weak` 0–1, `cov` 0/1. Priority = Σ wᵢ·fᵢ with weights (1, 2, 5, 1, 0.5) from config                                      |
| Q2.2 | Order: priority desc, stability asc, item id asc. Any scheduler version, through the registry                                                                                                   |
| Q3.1 | Budget from `revision_settings.dailyBudgetSec` (default 900, bounds 300–3600); no row needed                                                                                                    |
| Q3.2 | cost(type) = clamp(user's median latency for the type, or prior 20 s MCQ/cloze, 60 s short; 5–120 s) + 10 s. N = floor(budget / avg cost over the last 100 solo reviews; prior 30 s)            |
| Q3.3 | After selection, drop the lowest-priority non-reserved items while total cost > 1.15 × budget                                                                                                   |
| Q4.1 | Cap, reserve, remainder (D-09): new ≤ 25 % of N, and only in slots old items don't need; old pool ≥ N ⇒ no new and `backlog: true`; 15 % misconception reserve; < 20 solo reviews ⇒ new cap = N |
| Q5.1 | Interleave: greedy, highest priority whose topic differs from the last; nothing lost or duplicated                                                                                              |
| Q6.1 | `POST /api/review/session` get-or-creates today's row (plan entries + meta) and returns `reviewSessionViewSchema`; safe under concurrent calls                                                  |
| Q6.2 | `GET /api/review/next` serves the first plan entry that is unanswered (no solo `review_log` row since the session was created), not pending, live and still eligible; payload unchanged         |
| Q6.3 | All entries answered or skipped ⇒ `done_for_today { can_extend }`                                                                                                                               |
| Q6.4 | `POST /api/review/session/extend` adds another N from candidates not in the plan, new cap lifted, `extended_count + 1`, never repeats                                                           |
| Q6.5 | A new local day gets a new session; no carry-over logic. Two tabs share one plan                                                                                                                |
| Q7.1 | Each entry keeps its features; the review screen shows one "why am I seeing this" line from the largest weighted contribution                                                                   |
| Q8.1 | Review screen: done / planned, remaining minutes, backlog notice, done-for-today with "Study more"; D-14 and D-35 untouched                                                                     |
| Q9.1 | All constants in `config.ts` (the spec's `queue` block); a config hash in each session's meta                                                                                                   |
| Q9.2 | Features, scoring, ranking, budget, selection, interleaving are pure functions over arrays; only the session code touches the DB; time is injected                                              |
| Q9.3 | One query loads all of a user's seen cards; no cache, no background job. No schema or contract change without both developers' approval                                                         |

### 1.2 Acceptance criteria

| ID   | Criterion                                                                                                                                                                                   |
| ---- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| QA1  | Golden ranker: §9.1 vectors rank B → C → A → E → F → D with priorities 6.5, 5.6, 2.0, 1.5, 0.8, 0.5. Never edited to make it pass                                                           |
| QA2  | §9.2 (N = 4 ⇒ B C A E), §9.3 (10 items: 3 misconceptions, 7 due, 0 new) and §9.4 (22 items) reproduce                                                                                       |
| QA3  | ≥ 3 000 seeded selection cases, seed printed on failure: the eight properties in §9 of this plan                                                                                            |
| QA4  | Determinism: same inputs ⇒ identical plan                                                                                                                                                   |
| QA5  | Cutoff correct at IST/UTC boundaries and when `now` equals the cutoff exactly                                                                                                               |
| QA6  | Integration: concurrent get-or-create ⇒ one row; extend never repeats; retired and pending items skipped; day rollover ⇒ new session; yesterday's misconception is in today's plan, flagged |
| QA7  | `buildSession` over 10 000 `card_state` rows < 150 ms                                                                                                                                       |
| QA8  | Nothing due and no items ⇒ `nothing_due`; a brand-new user with items gets a cold-start session (up to N new), not six questions                                                            |
| QA9  | Playwright: answering every item of a small plan ends in "done for today"; "Study more" adds items without repeats                                                                          |
| QA10 | `npm run check` green                                                                                                                                                                       |

### 1.3 Out of scope

From the brief: exam mode and the exam-due pool, cloze and short-answer screens and grading, analytics and dashboard, the misconception list and teaching-bot flow, topic tagging (Anurag), weight tuning, learned ranking, schema changes, wiring the worker to real ingestion. Also: carrying unanswered items over between days (the spec says there is none), and any background or nightly plan building.

---

## 2. Where the code is today

| Area                       | Today (after VS1)                                                                                                                                                                                    | Where                                                                                                                 |
| -------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| `GET /next`                | Phase 1 shim: earliest effective-due card (two indexed queries, VS1 DD-10), else oldest new MCQ; no budget, no session                                                                               | [present.ts](../../../revision/src/review/present.ts)                                                                 |
| Progress                   | `done` = solo answers since **UTC** midnight; `planned` = done + due + new (D-30)                                                                                                                    | same file, `progressToday`                                                                                            |
| Time                       | `startOfNextLocalDay`, `resolveTimeZone` exported; an internal `localDate()` (yyyymmdd) exists but is not exported                                                                                   | [time.ts](../../../revision/src/time.ts)                                                                              |
| Settings                   | `userTimeZone()` only; no budget read                                                                                                                                                                | [settings.ts](../../../revision/src/settings.ts)                                                                      |
| Misconception              | `isMisconception`, `misconceptionUntilAfter`, `effectiveDueAt`                                                                                                                                       | [misconception.ts](../../../revision/src/misconception.ts)                                                            |
| Latency                    | `latencyMediansFromDb`, `cachedLatencyMedians`; the web app holds one cached source per process (`latencyMedians()`)                                                                                 | [latency.ts](../../../revision/src/grading/latency.ts), [review-engine.ts](../../../../apps/web/lib/review-engine.ts) |
| Config                     | grading, cache and time-zone constants; **no `queue` block**                                                                                                                                         | [config.ts](../../../revision/src/config.ts)                                                                          |
| Schema                     | `review_sessions` (`plan`, `meta`, `extended_count`, `UNIQUE(user_id, local_date)`, `created_at DEFAULT now()`), `review_pending`, `revision_settings.daily_budget_sec`                              | [schema.prisma](../../../db/prisma/schema.prisma)                                                                     |
| Contracts                  | `reviewSessionViewSchema` (no `backlog`), `sessionProgressSchema`, `done_for_today { can_extend }`; `reviewItemViewSchema` is strict and the `ok` variant strips unknown keys (no room for a reason) | [review.ts](../../../contracts/src/review.ts)                                                                         |
| Access                     | `itemsReadableBy(userId)` = owner-only today                                                                                                                                                         | [access.ts](../../../db/src/access.ts)                                                                                |
| Review screen              | handles `question`, `nothing_due`, `done_for_today` (no "Study more"); shows "category · done of planned done today"                                                                                 | [review-session.tsx](../../../../apps/web/app/review/review-session.tsx)                                              |
| Tests that assume the shim | VS1's `presentNext` integration tests ("nothing_due until midnight") and E2E AC7 steps 4–5 ("Nothing to review right now"); both existing review E2E tests end on that text                          | `review.int.test.ts`, `apps/web/e2e/review.e2e.mts`                                                                   |
| Other callers              | `packages/ingest/src/ingest.int.test.ts` calls `presentNext` once after ingest and expects an item                                                                                                   |                                                                                                                       |

---

## 3. Architecture and data flow

### 3.1 Module layout

```mermaid
flowchart TB
  subgraph web["apps/web"]
    RS["POST /api/review/session"]
    RX["POST /api/review/session/extend"]
    RN["GET /api/review/next"]
    UI["review-session.tsx"]
  end
  subgraph q["packages/revision/src/queue (pure unless marked)"]
    FE["features.ts · extractFeatures, topicWeakness"]
    RK["rank.ts · score, rank"]
    BU["budget.ts · costSec, avgCostSec, slotsFor, trim"]
    SE["select.ts · select"]
    IN["interleave.ts · interleave"]
    EX["explain.ts · reasonFor"]
    PL["plan.ts · planFor (composes the above), plan/meta Zod schemas, configHash"]
    LD["load.ts · loadPools (IO)"]
    SS["session.ts · getOrCreateSession, nextInSession, extendSession, sessionView (IO)"]
  end
  PN["review/present.ts · presentNext → session"]
  DB[("Postgres")]
  UI --> RS & RX & RN
  RS --> SS
  RX --> SS
  RN --> PN --> SS
  SS --> LD --> DB
  SS --> PL
  PL --> FE & RK & BU & SE & IN & EX
  SS --> DB
```

**Rule:** everything in `features`, `rank`, `budget`, `select`, `interleave`, `explain` and `plan` takes arrays and numbers and returns arrays and numbers. No `Date.now()`, no DB, no randomness. `load.ts` and `session.ts` are the only modules that do IO.

### 3.2 Building a session (first call of the local day)

```mermaid
sequenceDiagram
  participant R as route (POST /session or GET /next)
  participant S as session.ts
  participant L as load.ts
  participant P as plan.ts (pure)
  participant DB as Postgres
  R->>S: getOrCreateSession(userId, deps)
  S->>DB: revision_settings (zone, budget; defaults if no row)
  S->>S: now, localDate(now, zone), cutoff = startOfNextLocalDay(now, zone)
  S->>DB: BEGIN · advisory lock (session:user:localDate)
  S->>DB: review_sessions row for (user, localDate)?
  alt row exists with a non-empty plan
    S-->>R: row
  else none, or the saved plan is empty
    S->>L: loadPools(user, now, cutoff)
    L->>DB: seen cards (one query) · new pool (≤ 200) · pending ids · cost inputs · solo review count
    L-->>S: pools
    S->>P: planFor(pools, ctx, config)
    P-->>S: entries + meta
    S->>DB: INSERT (or rebuild the empty row) with created_at = now
  end
  S->>DB: COMMIT
```

### 3.3 Serving the next item

```mermaid
flowchart LR
  A["getOrCreateSession"] --> B["plan entries in order"]
  B --> C{"for each entry:<br/>answered since created_at? pending?<br/>retired / unreadable / deleted?<br/>no longer due or new?"}
  C -->|first that passes| D["present it: token, shuffle,<br/>category from the entry"]
  C -->|none pass| E{"plan empty and<br/>pools empty?"}
  E -->|yes| F["nothing_due"]
  E -->|no| G["done_for_today { can_extend }"]
```

`can_extend` = the pools, recomputed now, hold at least one candidate that is not in the plan.

### 3.4 Pure pipeline inside `planFor`

```
candidates  = old pool (due ∪ open misconception) + new pool
features    = extractFeatures(candidate, ctx)       ctx: now, cutoff, weakness by topic, scheduler per card
priority    = score(features, weights)
ranked      = rank(candidates)                      priority desc, stability asc, item id asc
N           = slotsFor(budgetSec, avgCostSec)
selected    = select(rankedOld, rankedNew, { N, newCap, misShare, shortCap })
trimmed     = trim(selected, costSec, budgetSec, slack 1.15, keep the reserve)
ordered     = interleave(trimmed, lastTopic = null)
entries     = ordered.map(c => ({ item_id, category, topic_key, priority, features, ext: 0 }))
meta        = { ranker_version, config_hash, N, qNew, qOld, misReserve, backlog, avg_cost_sec, exam_ids: [], built_at, extensions: [] }
```

---

## 4. Data models and interfaces

### 4.1 Tables used (no migration)

| Table                          | Use                                                                                                                          |
| ------------------------------ | ---------------------------------------------------------------------------------------------------------------------------- |
| `card_state`                   | old pool and topic weakness: `item_id`, `scheduler_version`, `state`, `due_at`, `misconception_until`                        |
| `items` → `chunks` → `sources` | type, `retired_at`, `created_at`, `source_id` (topic key), source `created_at` (new-pool order)                              |
| `review_log`                   | "answered" (solo, `reviewed_at ≥ session.created_at`), cost inputs (last 100 solo), cold start (solo count < 20)             |
| `review_pending`               | excluded items (nothing writes it yet; queried anyway)                                                                       |
| `revision_settings`            | `timezone`, `daily_budget_sec`; defaults when there is no row; never created here                                            |
| `review_sessions`              | one row per (user, local date): `budget_sec`, `plan`, `meta`, `extended_count`, `created_at` **set from the injected clock** |

### 4.2 Config (`packages/revision/src/config.ts`, values from 10 §2)

```ts
export const DEFAULT_QUEUE: QueueConfig = {
  rankerVersion: "ranker-v1",
  weights: { overdue: 1.0, exam: 2.0, misconception: 5.0, weakness: 1.0, coverage: 0.5 },
  overdueCap: 10, // D-16
  stabilityFloorDays: 0.1,
  newShare: 0.25,
  misconceptionReserveShare: 0.15,
  coldStartReviews: 20,
  shortAnswerSessionCap: 4,
  defaultBudgetSec: 900,
  budgetBoundsSec: [300, 3600],
  feedbackSec: 10,
  costPriorSec: { mcq: 20, cloze: 20, short_answer: 60 },
  costClampSec: [5, 120],
  trimSlack: 0.15,
  newPoolLimit: 200,
  costWindow: 100,
  costPriorAvgSec: 30,
  exam: { tauDays: 10, scopeShare: 0.5 }, // used once exam mode lands; exam_term is 0 until then
};
```

`configHash(DEFAULT_QUEUE)` = SHA-256 (node:crypto) of the JSON with sorted keys, first 16 hex characters.

Rounding: `Math.round` (half up). It reproduces the spec's numbers: round(0.6) = 1, round(1.5) = 2, round(7.5) = 8.

### 4.3 Stored plan and meta (internal DB JSON, validated with Zod on every read, like `cardStateSchema`)

```ts
// queue/plan.ts
const planEntrySchema = z.object({
  item_id: z.uuid(),
  category: reviewCategorySchema, // "review" | "misconception" | "new"
  topic_key: z.string(), // "src:<source_id>" until topics exist
  priority: z.number(),
  features: z.object({
    overdue: z.number(),
    exam: z.number(),
    mis: z.number(),
    weak: z.number(),
    cov: z.number(),
  }),
  ext: z.number().int().nonnegative(), // 0 = original plan, k = added by the k-th extension
});
const planMetaSchema = z.object({
  ranker_version: z.string(),
  config_hash: z.string(),
  N: z.number().int(),
  qNew: z.number().int(),
  qOld: z.number().int(),
  misReserve: z.number().int(),
  backlog: z.boolean(),
  avg_cost_sec: z.number(),
  exam_ids: z.array(z.uuid()),
  built_at: z.iso.datetime(),
  extensions: z.array(
    z.object({
      at: z.iso.datetime(),
      N: z.number().int(),
      added: z.number().int(),
      backlog: z.boolean(),
    }),
  ),
});
```

### 4.4 Module interfaces

```ts
// queue/features.ts
export interface Candidate {
  itemId: string;
  type: ItemType;
  topicKey: string;
  card: null | {
    schedulerVersion: string;
    state: CardState;
    dueAt: Date;
    misconceptionUntil: Date | null;
  };
}
export interface Features {
  overdue: number;
  exam: number;
  mis: number;
  weak: number;
  cov: number;
}
export interface FeatureContext {
  now: Date;
  cutoff: Date;
  registry: SchedulerRegistry;
  weaknessByTopic: ReadonlyMap<string, number>;
  overdueCap: number;
  stabilityFloorDays: number;
}
export function topicWeakness(
  seen: readonly Candidate[],
  now: Date,
  registry: SchedulerRegistry,
): Map<string, number>;
export function extractFeatures(c: Candidate, ctx: FeatureContext): Features;

// queue/rank.ts
export interface Ranked extends Candidate {
  features: Features;
  priority: number;
  stabilityDays: number;
}
export function score(f: Features, w: QueueConfig["weights"]): number;
export function rank<T extends { priority: number; stabilityDays: number; itemId: string }>(
  items: readonly T[],
): T[];

// queue/budget.ts
export type CostModel = Record<ItemType, number>; // seconds, feedback included
export function costModel(
  mediansMs: Partial<Record<ItemType, number | null>>,
  cfg: QueueConfig,
): CostModel;
export function avgCostSec(
  recentTypes: readonly ItemType[],
  model: CostModel,
  cfg: QueueConfig,
): number;
export function slotsFor(budgetSec: number, avgCostSec: number): number;
export function trim<T extends Ranked & { reserved: boolean }>(
  selected: readonly T[],
  model: CostModel,
  budgetSec: number,
  slack: number,
): T[];

// queue/select.ts
export interface SelectInput {
  old: readonly Ranked[];
  fresh: readonly Ranked[];
  N: number;
  coldStart: boolean;
  cfg: QueueConfig;
}
export interface Selection {
  picked: (Ranked & { reserved: boolean })[];
  qNew: number;
  qOld: number;
  misReserve: number;
  backlog: boolean;
}
export function select(input: SelectInput): Selection;

// queue/interleave.ts
export function interleave<T extends { topicKey: string }>(
  byPriority: readonly T[],
  lastTopic?: string | null,
): T[];

// queue/explain.ts
export type ReasonKind = "misconception" | "overdue" | "exam" | "weakness" | "coverage";
export function reasonFor(
  entry: PlanEntry,
  ctx: { weights: QueueConfig["weights"]; sourceTitle?: string; overdueDays?: number },
): { kind: ReasonKind; message: string };

// queue/load.ts (IO)
export interface Pools {
  seen: Candidate[];
  old: Candidate[];
  fresh: Candidate[];
  pendingItemIds: Set<string>;
  recentTypes: ItemType[];
  soloReviewCount: number;
  mediansMs: Partial<Record<ItemType, number | null>>;
}
export function loadPools(
  db: Database,
  userId: string,
  at: { now: Date; cutoff: Date },
  deps: { medians: LatencyMedianSource; cfg: QueueConfig },
): Promise<Pools>;

// queue/session.ts (IO)
export interface SessionDeps {
  db: Database;
  clock: Clock;
  registry: SchedulerRegistry;
  grading: GradingConfig;
  queue: QueueConfig;
  medians?: LatencyMedianSource;
}
export function getOrCreateSession(userId: string, deps: SessionDeps): Promise<StoredSession>;
export function nextInSession(
  userId: string,
  deps: SessionDeps,
): Promise<
  | { kind: "entry"; entry: PlanEntry; progress: SessionProgress }
  | { kind: "done"; canExtend: boolean }
  | { kind: "nothing" }
>;
export function extendSession(userId: string, deps: SessionDeps): Promise<ReviewSessionView>;
export function sessionView(userId: string, deps: SessionDeps): Promise<ReviewSessionView>;

// settings.ts (extended)
export function userRevisionSettings(
  db: Pick<Database, "revisionSettings">,
  userId: string,
  cfg: QueueConfig,
): Promise<{ timeZone: string; budgetSec: number }>;

// time.ts (one new export)
/** The calendar date of `at` in `timeZone`, as "YYYY-MM-DD" (review_sessions.local_date). */
export function localDateOf(at: Date, timeZone: string): string;
```

### 4.5 API

| Route                             | Request | Response                               | Notes                                                                           |
| --------------------------------- | ------- | -------------------------------------- | ------------------------------------------------------------------------------- |
| `POST /api/review/session`        | none    | `reviewSessionViewSchema`              | get-or-create; `exam_ids: []`; 401 signed out                                   |
| `POST /api/review/session/extend` | none    | `reviewSessionViewSchema`              | no candidates ⇒ 200 with the view unchanged                                     |
| `GET /api/review/next`            | none    | `reviewNextResponseSchema` (unchanged) | creates today's session if needed (QD-2); `progress` now comes from the session |

Both new routes use VS1's `reviewClock(request)`, so the E2E test clock works for them too.

**Gated contract addition (QD-13, needs Anurag's approval):** optional `reason: { kind, message }` on the `ok` variant of `reviewNextResponseSchema`, and optional `backlog: boolean` on `reviewSessionViewSchema`, plus fixtures. Both are additive and optional, so existing clients and fixtures stay valid.

### 4.6 Session view numbers

| Field           | Definition                                                                                                  |
| --------------- | ----------------------------------------------------------------------------------------------------------- |
| `done`          | plan entries with a solo `review_log` row since `created_at`                                                |
| `planned`       | `done` + entries still eligible and unanswered (skipped entries drop out, so the counter can reach the end) |
| `remaining_sec` | Σ cost of the still-eligible unanswered entries, rounded                                                    |
| `composition`   | counts by category over the same `planned` entries                                                          |
| `budget_sec`    | the session row's `budget_sec`                                                                              |

---

## 5. Files

`A` = added, `M` = modified.

```
packages/revision/src/
├── config.ts                    M  DEFAULT_QUEUE, QueueConfig type
├── time.ts / time.test.ts       M  localDateOf()
├── settings.ts                  M  userRevisionSettings() (zone + budget)
├── index.ts                     M  exports
├── queue/
│   ├── features.ts (+ .test)    A
│   ├── rank.ts (+ .test)        A  includes the golden test
│   ├── budget.ts (+ .test)      A
│   ├── select.ts (+ .test)      A  includes §9.2–§9.5 and the 3 000-case property suite
│   ├── interleave.ts (+ .test)  A
│   ├── explain.ts (+ .test)     A
│   ├── plan.ts (+ .test)        A  planFor, Zod schemas, configHash
│   ├── load.ts                  A
│   ├── session.ts               A
│   └── session.int.test.ts      A  pools, get-or-create, next, extend, rollover, performance
├── review/present.ts            M  delegates to the session; the shim is removed
├── review/review.int.test.ts    M  VS1 shim tests rewritten to session semantics
└── test/seed.ts                 M  bulk seeding (many items, card states, settings rows)

packages/contracts/src/review.ts + fixtures   M  only if QD-13 is approved

apps/web/
├── app/api/review/session/route.ts         A
├── app/api/review/session/extend/route.ts  A
├── app/api/review/next/route.ts            M  session deps
├── lib/review-engine.ts                    M  sessionDeps(request)
├── app/review/review-session.tsx           M  progress, remaining minutes, notices, Study more, why-line
└── e2e/review.e2e.mts                      M  new plan / Study more test; existing endings updated

packages/docs/README.md, task-distribution.md   M  (versioned)
packages/docs/revision-engine/11-decisions.md, 06-queue-ranker.md   M  (local notes)
```

**Not touched:** `packages/db`, `packages/scheduler`, `packages/llm`, the answer route and `recordReview` (the 30 s guard and idempotency stay as they are).

---

## 6. Design decisions (recommended)

| #     | Decision                      | Recommended                                                                                                                                                                                         | Rejected and why                                                                                                                                                                                                              | Confirm in |
| ----- | ----------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------- |
| QD-1  | What the old pool may contain | Cards whose item is **readable** (`itemsReadableBy`), as today. This deviates from the brief's bank ("plus items they hold a card_state for")                                                       | The brief's literal bank: `recordReview` returns 403 for unreadable items and 05 §10 says revoked items leave the queue, so they would be served and then refused. Identical today (owner-only); revisit with duels (Phase 5) | 2.1        |
| QD-2  | Who creates the session       | `GET /next` get-or-creates it implicitly; `POST /session` returns the view                                                                                                                          | Require `POST /session` first: breaks the current screen and the ingest test until both change                                                                                                                                | 2.3        |
| QD-3  | Concurrent first calls        | Advisory transaction lock on `session:<user>:<localDate>` (the `lockCard` pattern), then check, build, insert. The plan is built once                                                               | `INSERT … ON CONFLICT DO NOTHING`: both build, one is thrown away. Catching P2002: the same, plus error handling                                                                                                              | 2.2        |
| QD-4  | An empty plan                 | Saved, but rebuilt in place on the next call while it is still empty                                                                                                                                | "Built once a day" literally: a new user who opens /review before generating questions would be stuck on "done for today" all day                                                                                             | 2.2        |
| QD-5  | `review_sessions.created_at`  | Set from the injected clock                                                                                                                                                                         | DB `now()`: breaks injected-clock tests, the E2E test clock and the "answered since created_at" rule                                                                                                                          | 2.2        |
| QD-6  | `planned` and `remaining_sec` | As §4.6: skipped entries drop out; remaining = cost of what is left                                                                                                                                 | `planned` = plan length: the counter never reaches the end when entries are skipped                                                                                                                                           | 2.2        |
| QD-7  | Average cost                  | Mean of `cost(type)` over the types of the last 100 solo reviews (the spec defines cost per item); prior 30 s with no reviews                                                                       | Mean of each review's own clamped latency + 10: a second definition of cost next to the per-type one                                                                                                                          | 1.4        |
| QD-8  | Median used by the cost model | VS1's `LatencyMedianSource` (same window, minimum and cap; the web app passes its cached instance)                                                                                                  | A separate median: two meanings of "the user's median"                                                                                                                                                                        | 2.1        |
| QD-9  | Topic key                     | `src:<source_id>` (06 §3.4)                                                                                                                                                                         | `source:<id>` (the brief's wording): same thing, but different from the spec                                                                                                                                                  | 1.2        |
| QD-10 | Topic weakness inputs         | Seen, live, readable cards of the topic, any type, R at `now` through each card's scheduler                                                                                                         | Including retired cards: their R decays forever and inflates weakness                                                                                                                                                         | 1.2        |
| QD-11 | Category at serve time        | The plan entry's category (stable for the day)                                                                                                                                                      | Recompute from the live card: the badge could change between tabs                                                                                                                                                             | 2.3        |
| QD-12 | Extend details                | Same selection over candidates not in the plan with `newCap = N_ext`; interleave seeded with the plan's last topic; each extension is recorded in `meta.extensions`; no candidates ⇒ 200, unchanged | 409 when there is nothing to add: the UI already hides the button through `can_extend`                                                                                                                                        | 2.4        |
| QD-13 | Why-line and backlog notice   | **Gated contract addition** (§4.5), approved by both developers, then build both. Without approval: a category-only why-line (three fixed messages) and no backlog notice                           | Smuggling the data through another field, or building it without approval: breaks the contract rule                                                                                                                           | 3.2        |
| QD-14 | Load query                    | Prisma nested `select` (one query per pool) and measure against 150 ms; stop and flag before any raw SQL                                                                                            | Raw SQL from the start: would re-implement `itemsReadableBy`                                                                                                                                                                  | 2.1        |
| QD-15 | Plan JSON                     | Validated with internal Zod schemas on every read (not a contract)                                                                                                                                  | Trust the JSON: a corrupt row would serve garbage silently                                                                                                                                                                    | 1.1        |
| QD-16 | Stacking                      | Branch `feat/queue-ranker` from `feat/vs1-misconception-latency`; rebase onto `master` after VS1 merges                                                                                             | Wait for the VS1 merge: blocks this work on a review                                                                                                                                                                          | 0.1        |
| QD-17 | "Due today"                   | Due before the cutoff, as the spec says: an item due at 15:00 can be served at 09:00 (R slightly above 0.9)                                                                                         | Due before `now`: the plan would shrink and grow during the day, against "built once"                                                                                                                                         | 1.2        |

---

## 7. Edge cases

| #     | Case                                                                   | Behaviour                                                                                       | Proven in |
| ----- | ---------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- | --------- |
| Q-E1  | `due_at` exactly at the cutoff                                         | Not due today (strict `<`); 1 ms earlier is due                                                 | 1.2, 2.1  |
| Q-E2  | `now` exactly at local midnight                                        | `local_date` is the new day; cutoff is the following midnight                                   | 2.2       |
| Q-E3  | IST 00:00–05:29 (UTC date behind)                                      | `local_date` and cutoff follow IST, not UTC                                                     | 2.2       |
| Q-E4  | Misconception made today (`misconception_until` = cutoff)              | Not in today's plan; in tomorrow's, flagged                                                     | 2.2       |
| Q-E5  | Overdue with S ≈ 0.2                                                   | Capped at 10 (D-16)                                                                             | 1.2       |
| Q-E6  | Topic with no other seen items                                         | Weakness from that card alone; a new item in a topic with no seen items has weakness 0          | 1.2       |
| Q-E7  | Equal priorities                                                       | Stability asc, then item id asc                                                                 | 1.3       |
| Q-E8  | Old pool ≥ N                                                           | No new items, `backlog: true`                                                                   | 1.5       |
| Q-E9  | More misconceptions than the reserve                                   | The rest compete in the old pool, where w3 = 5 puts them near the top                           | 1.5       |
| Q-E10 | Fewer than 20 solo reviews                                             | New cap = N                                                                                     | 1.5       |
| Q-E11 | Light day                                                              | Session shorter than N, on purpose                                                              | 1.5       |
| Q-E12 | Only one topic left                                                    | Back-to-back repeats are allowed                                                                | 1.6       |
| Q-E13 | Item answered elsewhere (another tab, a duel) after the plan was built | Answered, or no longer due ⇒ skipped silently                                                   | 2.3       |
| Q-E14 | Item retired, deleted or made unreadable mid-day                       | Skipped                                                                                         | 2.3       |
| Q-E15 | Item gets a `review_pending` row                                       | Skipped while pending                                                                           | 2.3       |
| Q-E16 | Two tabs                                                               | Same plan; the 30 s duplicate guard still applies; the second tab skips what the first answered | 2.3       |
| Q-E17 | New items created mid-day                                              | Not in today's plan; they enable `can_extend`                                                   | 2.3, 2.4  |
| Q-E18 | Empty plan, items created later in the day                             | The empty plan is rebuilt on the next call (QD-4)                                               | 2.2       |
| Q-E19 | Two concurrent extends                                                 | Serialised by the session lock; the second sees the first's entries and adds only new ones      | 2.4       |
| Q-E20 | Budget changed mid-day                                                 | Today's plan keeps its `budget_sec`; an extension uses the new budget                           | 2.4       |
| Q-E21 | Zone changed mid-day                                                   | The local date may change ⇒ a different session row; old rows stay                              | 2.2       |
| Q-E22 | Placeholder-v0 or SM-2 cards                                           | Features through `registry.get(version)`, never FSRS directly                                   | 1.2       |
| Q-E23 | Short answers turned on later                                          | The cap of 4 is already enforced in `select`                                                    | 1.5       |

---

## 8. Roadmap

One subtask at a time; each ends green on its **Verify** line.

```mermaid
flowchart LR
  S01["0.1 baseline"] --> S11["1.1 config + plan schema"]
  S11 --> S12["1.2 features"] --> S13["1.3 rank + golden"]
  S11 --> S14["1.4 budget"]
  S13 --> S15["1.5 select"]
  S14 --> S15
  S15 --> S16["1.6 interleave + explain"]
  S16 --> S17["1.7 planFor"]
  S17 --> S21["2.1 load pools"]
  S21 --> S22["2.2 get-or-create"]
  S22 --> S23["2.3 next in session"]
  S23 --> S24["2.4 extend"]
  S24 --> S31["3.1 routes"]
  S31 --> S32["3.2 contract (gated)"]
  S32 --> S33["3.3 review screen"]
  S33 --> S34["3.4 Playwright"]
  S34 --> S41["4.1 docs + final"]
```

Commands: `check` = `npm run check`; `int` = `npm run test:integration --workspace @repo/revision` (needs `npm run infra:up`); `e2e` = `npm run test:e2e -- --output <a folder outside apps/web>` (VS1 note: the default output folder sits in Turbopack's watch tree and causes reload loops; `REVIEW_TEST_CLOCK=1` is in `apps/web/.env.local`).

### Phase 0 — Baseline

**0.1 Branch and baseline (QD-16)**

- Branch `feat/queue-ranker` from `feat/vs1-misconception-latency` (`b051964`).
- Run `check`, `npm run test:integration`, `e2e` and record them. Known failures: 2 notes E2E tests (autosave), pre-existing and not ours.
- Done when results are recorded. No code.

### Phase 1 — Pure core (no database)

**1.1 Queue config and plan schema — Q9.1 (QD-15)**

- Files: `config.ts`, `queue/plan.ts` (schemas and `configHash` only), `queue/plan.test.ts`.
- Build: `QueueConfig` + `DEFAULT_QUEUE` (§4.2); `planEntrySchema`, `planMetaSchema` (§4.3); `configHash`.
- Tests: the hash is stable for the same config and changes when any value changes; the schemas accept a valid plan and reject a missing field or a bad category.
- Verify: `check`.

**1.2 Features — Q2.1 (QD-9, QD-10, QD-17)**

- Files: `queue/features.ts` (+ test).
- Build: `topicWeakness`, `extractFeatures` per 06 §3; exam = 0; `mis` = 1 iff `misconception_until` < cutoff; `cov` = 1 for new; stability via `registry.get(version).stabilityDays`, floor 0.1; overdue capped.
- Tests: overdue (not late, late, new, S floor, cap at 10, S = 2 four days late = 2.0, S = 60 four days late ≈ 0.07); weakness (empty topic, single card, mixed); flag boundary at the cutoff (Q-E1, Q-E4); placeholder and SM-2 cards (Q-E22).
- Verify: `check`.

**1.3 Score, rank and the golden test — Q2.1, Q2.2, QA1, QA4**

- Files: `queue/rank.ts` (+ test).
- Tests: **golden §9.1** (exact priorities 6.5, 5.6, 2.0, 1.5, 0.8, 0.5 to 1e-9; order B C A E F D), marked "never edit to pass"; ties by stability, then id; `rank` does not mutate its input; the same input gives the same output.
- Verify: `check`.

**1.4 Budget — Q3.1–Q3.3 (QD-7)**

- Files: `queue/budget.ts` (+ test).
- Tests: no history gives the cost model {mcq 30, cloze 30, short 70} and avg 30, so N = 30 at 900 s; a median of 2 s is clamped to 5 (+10); a median of 300 s is clamped to 120 (+10); N = floor; `trim` drops the lowest-priority non-reserved item first, never a reserved one, and does nothing within 1.15 × budget.
- Verify: `check`.

**1.5 Select — Q4.1, Q1.4, QA2, QA3**

- Files: `queue/select.ts` (+ test).
- Build: 06 §6 exactly (`newCap`, `qNew`, `qOld`, `misReserve`, reserve first, then old by priority, then new, short-answer cap 4).
- Tests: §9.2 (picks C, B, A, E; backlog; F and D dropped); §9.3 (N = 10, 14 due, 3 mis, 20 new ⇒ 3 mis + 7 due + 0 new, backlog); §9.4 (N = 30, 12 due, 2 mis, 40 new ⇒ 22); §9.5 (cold start ⇒ up to 30 new). Property suite: ≥ 3 000 seeded cases (mulberry32, seed in the failure message): picked ≤ N; no duplicates; short answers ≤ 4; new ≤ round(0.25 N) unless cold start; old ≥ N ⇒ no new; every reserved misconception included; no free slot while eligible old items remain (apart from the short-answer cap).
- Verify: `check`.

**1.6 Interleave and explain — Q5.1, Q7.1**

- Files: `queue/interleave.ts`, `queue/explain.ts` (+ tests).
- Tests: §9.2 order B C A E; properties across the 3 000 cases (permutation of the input; an adjacent repeat only when every remaining item shares the topic); a `lastTopic` seed avoids a repeat across the extension boundary; `reasonFor` picks the largest weighted contribution, with the spec's five messages (06 §10) and a deterministic tie order (misconception > overdue > exam > weakness > coverage).
- Verify: `check`.

**1.7 `planFor` — composes 1.2–1.6 — QA4**

- Files: `queue/plan.ts` (+ test).
- Tests: given pools and a context, it returns entries and meta that match the schemas; the same input gives deep-equal output; meta numbers (N, qNew, qOld, misReserve, backlog, avg_cost_sec) are correct for the §9.4 shape.
- Verify: `check`.

### Phase 2 — Sessions (database)

**2.1 Load pools — Q1.2, Q1.3, Q9.3 (QD-1, QD-8, QD-14)**

- Files: `queue/load.ts`, `settings.ts` (`userRevisionSettings`), `time.ts` (`localDateOf`), `test/seed.ts`, `queue/session.int.test.ts` (pool section).
- Build: one query for seen cards (readable, live, with type and source id), one for the new pool (readable, live, MCQ, no card, `ORDER BY source.created_at DESC, chunk.created_at, item.created_at, id`, take 200), pending ids, the last 100 solo review types, the solo review count, medians per type through the injected source.
- Tests: due vs not due at the cutoff; misconception pool; retired, unreadable and pending items excluded; new-pool order and limit; defaults with no settings row; a bulk-seeded 10 000-card user loads correctly.
- Verify: `check`, `int`.

**2.2 Get-or-create — Q6.1, Q6.5, QA5, QA6, QA7, QA8 (QD-3, QD-4, QD-5, QD-6)**

- Files: `queue/session.ts` (`getOrCreateSession`, `sessionView`), tests.
- Tests: two concurrent calls ⇒ one row and the same plan; the second call returns the saved plan; a clock in the next IST day ⇒ a new row (Q-E2, Q-E3); a misconception from yesterday ⇒ today's plan has it, flagged; a cold-start user with 40 items ⇒ 30 new entries; no items and nothing due ⇒ empty plan, which is rebuilt once items exist (Q-E18); `created_at` equals the injected clock; **performance**: build over 10 000 cards < 150 ms (median of 3 after one warm-up).
- Verify: `check`, `int`.

**2.3 `nextInSession` and `presentNext` — Q6.2, Q6.3 (QD-2, QD-11)**

- Files: `queue/session.ts`, `review/present.ts`, `review/review.int.test.ts`.
- Build: `presentNext` serves the first eligible entry (§3.3); progress from §4.6; remove the shim and `progressToday` (supersedes D-30).
- Tests: entries served in plan order; answered entries skipped; retired, pending and unreadable entries skipped (Q-E13–Q-E15); all done ⇒ `done_for_today` with the right `can_extend`; nothing at all ⇒ `nothing_due`. Rewrite VS1's shim tests to the same intent under sessions: a misconception made at 21:00 IST is not served today and is served from the next local midnight (a new day means a new session). The ingest integration test still passes.
- Verify: `check`, `int`, `npm run test:integration` (all packages).

**2.4 Extend — Q6.4 (QD-12)**

- Files: `queue/session.ts`, tests.
- Tests: adds up to N_ext items, none already in the plan; `extended_count` increments; two concurrent extends do not duplicate (Q-E19); with no candidates ⇒ unchanged and `can_extend` false; the budget change mid-day applies to the extension (Q-E20).
- Verify: `check`, `int`.

### Phase 3 — Web

**3.1 Routes — Q6.1, Q6.4**

- Read `apps/web/AGENTS.md` and the matching guide in `node_modules/next/dist/docs/` first.
- Files: `apps/web/app/api/review/session/route.ts`, `session/extend/route.ts`, `next/route.ts`, `lib/review-engine.ts` (`sessionDeps(request)` with `reviewClock` and the cached medians).
- Tests: route unit tests where the repo has that pattern; otherwise covered by 3.4. 401 when signed out; responses parse with the contracts.
- Verify: `check`.

**3.2 Contract addition — gated (QD-13)**

- Only after Vaibhav **and** Anurag approve. Files: `packages/contracts/src/review.ts`, fixtures, `review/present.ts` (attach `reason`), `queue/session.ts` (`backlog` in the view).
- Without approval: skip this subtask, and 3.3 uses the fallback.
- Verify: `check` (fixture validation included).

**3.3 Review screen — Q7.1, Q8.1**

- Files: `apps/web/app/review/review-session.tsx`.
- Build: after hydration, `POST /session` alongside `GET /next` (D-35 kept); "done / planned" and "about N min left"; the why-line next to the category badge; the backlog notice when `backlog`; a "Done for today" state with a **Study more** button when `can_extend` (calls extend, then `GET /next`). D-14 untouched.
- Verify: `check`.

**3.4 Playwright — QA9**

- Files: `apps/web/e2e/review.e2e.mts`.
- New test: seed 2 MCQs, open /review (cold start ⇒ a 2-item plan), seed 2 more, answer both planned items ⇒ "Done for today" with Study more; click it ⇒ the 2 new items (ids differ from the first two); answer them ⇒ done, no Study more.
- Update: the existing tests' final "Nothing to review right now" becomes the done-for-today state; VS1's AC7 steps 4–5 expect done-for-today before midnight and the item after it.
- Verify: `e2e` (all review tests), `check`.

### Phase 4 — Docs and final verification

**4.1 Docs and final checks**

- Versioned: `packages/docs/README.md` (the `packages/revision` row and the "remain planned" sentence: daily sessions now exist), `packages/docs/task-distribution.md` (tick the queue-ranker items).
- Local notes: D-46 onwards for the confirmed QDs; D-30 marked superseded; a short note in `06-queue-ranker.md` on QD-1 and QD-4.
- Final: `npm run check`, `npm run test:integration`, `e2e`, then a manual smoke on the dev DB (a backlog user and a cold-start user).
- Done when all are green; commit or PR only when the user says so.

---

## 9. Verification matrix

| Criterion                       | Test                                         | Subtask  |
| ------------------------------- | -------------------------------------------- | -------- |
| QA1 golden ranking              | `queue/rank.test.ts`                         | 1.3      |
| QA2 §9.2–§9.4                   | `queue/select.test.ts`, `interleave.test.ts` | 1.5, 1.6 |
| QA3 3 000-case properties       | `queue/select.test.ts`, `interleave.test.ts` | 1.5, 1.6 |
| QA4 determinism                 | `rank.test.ts`, `plan.test.ts`               | 1.3, 1.7 |
| QA5 cutoff at IST/UTC and exact | `features.test.ts`, `session.int.test.ts`    | 1.2, 2.2 |
| QA6 session integration         | `queue/session.int.test.ts`                  | 2.2–2.4  |
| QA7 performance                 | `queue/session.int.test.ts`                  | 2.2      |
| QA8 nothing due / cold start    | `session.int.test.ts`, `review.int.test.ts`  | 2.2, 2.3 |
| QA9 Playwright                  | `apps/web/e2e/review.e2e.mts`                | 3.4      |
| QA10 `npm run check`            | every subtask                                | all      |

Selection properties (QA3): picked ≤ N · no duplicates · short answers ≤ 4 · new ≤ 25 % of N unless cold start · old ≥ N ⇒ no new · reserve honoured · no free slot while eligible old items remain · interleaving is a permutation that repeats a topic only when unavoidable.

---

## 10. Risks

| Risk                                                | Mitigation                                                                                                                                                 |
| --------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Prisma's nested select is too slow for 10 000 cards | Measured in 2.1/2.2. If it misses 150 ms, stop and choose with the user (narrower select, two flat queries, or a raw query with the access rule passed in) |
| The contract addition is not approved               | Fallback in QD-13; the server-side reason is computed anyway and sits in the plan entry                                                                    |
| VS1 changes during review                           | Stacked branch; rebase after the merge; VS1 tests that this work rewrites are listed in 2.3 and 3.4                                                        |
| A big extend or a heavy load from double-clicks     | The session lock serialises; the UI disables the button while the request runs                                                                             |
| Weights are hand-set                                | Documented (06 §10); every entry stores its features, so tuning data accumulates                                                                           |

---

## 11. Rollout

No migration. After deploy, the first `GET /next` of each user's day builds their session. Rollback: revert; the session rows stay in their table, unused.

---

## 12. Conventions for the implementing session

- Read the files named in each subtask, the spec sections cited, and for any `apps/web` change `apps/web/AGENTS.md` plus the matching Next.js guide.
- Pure modules never read the clock; `now` and the cutoff are passed in. IO modules get the clock from deps.
- Prisma only (raw SQL only for advisory locks); access always through `itemsReadableBy`.
- No changes to `packages/db`, `packages/scheduler` or `packages/llm`; `packages/contracts` only through the gated 3.2. No new dependencies.
- Doc comments on exported symbols, with the spec section; constants only in `config.ts`; Prettier width 100.
- Unit tests in `*.test.ts`, DB tests in `*.int.test.ts` (fresh ids, assertions filtered by your own users); randomised tests seeded, with the seed printed.
- Git: `feat/queue-ranker`, one conventional commit per subtask; commit, push and PR only when the user says so; never stage `docs/`.

---

## 13. Open questions for review

1. **QD-13, the contract gate.** The why-line and the backlog notice can't reach the screen without an additive contract change. Ask Anurag for approval of the two optional fields, or ship the fallback? **Ask Anurag; build the fallback only if he says no.**
2. **QD-1.** Keep the old pool readable-only, against the brief's wider bank, so the queue never serves an item the answer route refuses? **Yes.**
3. **QD-4.** Rebuild an empty plan on the next call instead of keeping it all day? **Yes.**
4. **QD-16.** Stack this on the unpushed VS1 branch instead of waiting for its merge? **Yes; push VS1 and open its PR first.**
