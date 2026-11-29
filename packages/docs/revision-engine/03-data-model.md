# 03 · Data model

> **Package:** `packages/db` (Drizzle schema + migrations). **Owner:** tables below are Vaibhav's; `packages/db` is jointly owned, so every change here needs **both** approvals (`task-distribution.md` §3).
> **Source of truth:** the contract in `build-plan.md` §7.1. This doc refines it (column types, constraints, indexes, semantics) and lists the few additions the engine needs. Additions are flagged **C-n** and collected in [11](11-decisions.md).

---

## 1. Entities

```mermaid
erDiagram
  users ||--o{ review_log : answers
  users ||--o{ card_state : remembers
  users ||--o{ exams : sets
  users ||--o{ review_sessions : plans
  users ||--o{ review_pending : submits
  users ||--|| revision_settings : configures
  sources ||--o{ chunks : contains
  chunks ||--o{ items : generates
  items ||--o{ card_state : "memory of"
  items ||--o{ review_log : "tested in"
  review_log {
    uuid id PK
    uuid item_id FK
    uuid user_id FK
    timestamptz reviewed_at
    smallint grade
    enum confidence
    boolean correct
    int latency_ms
    float elapsed_days
    enum context
    text scheduler_version
    jsonb response
  }
  card_state {
    uuid user_id PK
    uuid item_id PK
    text scheduler_version
    jsonb state
    timestamptz due_at
    timestamptz misconception_until
    timestamptz updated_at
  }
  exams {
    uuid id PK
    uuid user_id FK
    date exam_date
    uuid_array topic_ids
    real target_retention
  }
  review_sessions {
    uuid id PK
    uuid user_id FK
    date local_date
    int budget_sec
    jsonb plan
    jsonb meta
  }
```

**Ownership of rows.** `items` belong to _content_ (item → chunk → source), shared by everyone who can read the source. A student's **memory** of an item is `card_state(user_id, item_id)`. This is `build-plan.md` §7.3 and is why `items` has no `user_id`.

| Table                                                    | Written by                                                          | Read by                                       |
| -------------------------------------------------------- | ------------------------------------------------------------------- | --------------------------------------------- |
| `items`, `chunks`, `sources`, `topics`                   | Anurag's pipeline; Vaibhav's reconciliation sets `items.retired_at` | everyone                                      |
| **`review_log`**                                         | **`recordReview()` only**                                           | analytics, evaluation, queue (latency median) |
| **`card_state`**                                         | **`recordReview()` and `rebuildCardState()` only**                  | queue, exam, analytics                        |
| `exams`                                                  | exam API                                                            | queue, forecast                               |
| `review_sessions`, `review_pending`, `revision_settings` | session / answer / settings API                                     | same                                          |

---

## 2. Tables

### 2.1 `review_log` — append-only, source of truth

```sql
CREATE TYPE confidence     AS ENUM ('sure', 'think_so', 'no_idea');
CREATE TYPE review_context AS ENUM ('solo', 'duel');

CREATE TABLE review_log (
  id                uuid PRIMARY KEY,                     -- uuid v7; minted at presentation (solo) or by the duel server
  item_id           uuid        NOT NULL REFERENCES items(id),          -- no CASCADE: items with history are retired, not deleted
  user_id           uuid        NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  reviewed_at       timestamptz NOT NULL,                 -- server clock at commit, injected via Clock
  grade             smallint    NOT NULL CHECK (grade BETWEEN 1 AND 4),   -- 1 Again 2 Hard 3 Good 4 Easy
  confidence        confidence  NULL,                     -- NULL only for duel answers (build-plan §11.2)
  correct           boolean     NOT NULL,                 -- objective, never self-reported
  latency_ms        integer     NULL CHECK (latency_ms >= 0),
  elapsed_days      double precision NOT NULL DEFAULT 0 CHECK (elapsed_days >= 0),  -- since previous review of this pair; 0 for the first
  context           review_context NOT NULL,
  scheduler_version text        NOT NULL,                 -- version that produced the resulting state
  response          jsonb       NULL,                     -- C-1: what the student answered
  CONSTRAINT solo_has_confidence CHECK (context = 'duel' OR confidence IS NOT NULL)
);

CREATE INDEX review_log_user_time ON review_log (user_id, reviewed_at DESC);          -- latency median, "today", calibration
CREATE INDEX review_log_user_item ON review_log (user_id, item_id, reviewed_at);      -- per-item history, replay
CREATE INDEX review_log_item      ON review_log (item_id);                            -- item-level analytics
```

Semantics worth stating:

- `id` is **client-presented**: the `rid` inside the presentation token ([05](05-review-pipeline.md) §2.2). It is the idempotency key. uuid v7 sorts by time, so `(reviewed_at, id)` is a total order even if two timestamps collide.
- `response` (**C-1**, new, nullable) holds `{ "kind": "mcq", "option_id": "…" }` or `{ "kind": "text", "text": "…" }`. Without it the product's signature sentence — _"you answered X, your notes say Y"_ — cannot be rendered later from the dashboard. It also enables distractor analysis ("which wrong option attracts confident-wrong answers?"). Free text is the student's own data: deleted with the account, never used outside their own dashboard.
- `elapsed_days` is fractional (days since the previous review of the same `(user, item)`), unlike the library's integer calendar-day counter ([04](04-scheduler.md) §5.1).
- **Misconception is not a column.** It is `context='solo' AND confidence='sure' AND correct = false`.
- **Append-only:** the application role has `INSERT, SELECT` only. `REVOKE UPDATE, DELETE ON review_log FROM app_role;` Account erasure removes rows through `ON DELETE CASCADE` (referential actions run with the table owner's rights).

### 2.2 `card_state` — a cache of the log

```sql
CREATE TABLE card_state (
  user_id             uuid        NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  item_id             uuid        NOT NULL REFERENCES items(id),
  scheduler_version   text        NOT NULL,
  state               jsonb       NOT NULL,        -- shapes in §3; discriminated by state->>'kind'
  due_at              timestamptz NOT NULL,        -- mirror of state.due_at, for indexing
  misconception_until timestamptz NULL,            -- [05] §6.2
  updated_at          timestamptz NOT NULL,
  PRIMARY KEY (user_id, item_id)
);

CREATE INDEX card_state_due  ON card_state (user_id, due_at);
CREATE INDEX card_state_misc ON card_state (user_id, misconception_until) WHERE misconception_until IS NOT NULL;
```

- **One row per `(user, item)`**, so the primary key is those two columns (the contract left it open; [11](11-decisions.md) D-23). Running two schedulers side by side for one user isn't needed — comparison happens by replay ([09](09-evaluation.md)).
- A row exists **iff** the pair has at least one `review_log` row. "Never reviewed" = no row.
- It is a **materialised cache** of `fold(scheduler.next, review_log)`. It may be dropped and rebuilt at any time (§6). It exists purely for fast queue reads.
- `due_at` is duplicated from `state` on purpose: it is the one field the database filters on.

### 2.3 `exams`

```sql
CREATE TABLE exams (
  id               uuid PRIMARY KEY,
  user_id          uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  exam_date        date NOT NULL,                       -- local calendar date of the exam
  topic_ids        uuid[] NOT NULL CHECK (cardinality(topic_ids) > 0),   -- validated in the API (arrays cannot carry FKs)
  target_retention real NOT NULL DEFAULT 0.9 CHECK (target_retention BETWEEN 0.8 AND 0.97),
  created_at       timestamptz NOT NULL DEFAULT now()   -- additive
);
CREATE INDEX exams_user ON exams (user_id, exam_date);
```

### 2.4 `review_sessions` — the persisted daily plan (**C-2**)

```sql
CREATE TABLE review_sessions (
  id             uuid PRIMARY KEY,
  user_id        uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  local_date     date NOT NULL,                  -- the student's local day this plan belongs to
  budget_sec     integer NOT NULL,
  plan           jsonb NOT NULL,                 -- ordered entries with features; shape in [06] §8
  meta           jsonb NOT NULL,                 -- ranker_version, config_hash, N, qNew, qOld, backlog, …
  extended_count integer NOT NULL DEFAULT 0,
  created_at     timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, local_date)
);
```

Why persist the plan rather than recompute on every `next`: stable progress UI; same items after a tab close; **explainability** ("why am I seeing this" reads stored features); and a record of `(features → shown → outcome)` that a future weight-tuning study needs ([06](06-queue-ranker.md) §10).

### 2.5 `review_pending` — short-answer jobs in flight (**C-2**)

```sql
CREATE TABLE review_pending (
  review_id    uuid PRIMARY KEY,                  -- = the future review_log.id
  user_id      uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  item_id      uuid NOT NULL REFERENCES items(id),
  session_id   uuid NULL REFERENCES review_sessions(id) ON DELETE SET NULL,
  confidence   confidence NOT NULL,
  response     jsonb NOT NULL,
  latency_ms   integer NULL,
  submitted_at timestamptz NOT NULL,
  status       text NOT NULL CHECK (status IN ('queued', 'failed')),   -- deleted on success
  attempts     integer NOT NULL DEFAULT 0
);
CREATE INDEX review_pending_user ON review_pending (user_id, item_id);
```

Rows are deleted in the same transaction that writes the `review_log` row. The queue builder excludes items that have a row here so they aren't served twice ([05](05-review-pipeline.md) §8.3).

### 2.6 `revision_settings` (**C-2**)

```sql
CREATE TABLE revision_settings (
  user_id          uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  daily_budget_sec integer NOT NULL DEFAULT 900 CHECK (daily_budget_sec BETWEEN 300 AND 3600),
  timezone         text    NOT NULL DEFAULT 'Asia/Kolkata',     -- IANA name; defines "today" and "next day"
  updated_at       timestamptz NOT NULL DEFAULT now()
);
```

Created lazily on first use (or at signup by Anurag's flow). It deliberately lives outside `users` so the shared auth table doesn't change. The default time zone reflects the DPDP-driven India-first audience ([11](11-decisions.md) D-22).

---

## 3. Enumerations and JSON shapes

| Name                      | Values                             |
| ------------------------- | ---------------------------------- |
| `confidence`              | `sure`, `think_so`, `no_idea`      |
| `grade`                   | 1 Again · 2 Hard · 3 Good · 4 Easy |
| `context`                 | `solo`, `duel`                     |
| `items.type`              | `mcq`, `cloze`, `short`            |
| Item category (plan only) | `review`, `misconception`, `new`   |

`card_state.state` by scheduler family:

```jsonc
// fsrs6-v1
{ "kind": "fsrs", "difficulty": 2.111, "stability": 13.827, "scheduled_days": 14,
  "last_review_at": "2026-11-04T09:00:00.000Z", "due_at": "2026-11-18T09:00:00.000Z", "reps": 2, "lapses": 0 }
// sm2-v1
{ "kind": "sm2", "reps": 3, "interval": 15, "ease": 2.5,
  "last_review_at": "…", "due_at": "…", "lapses": 0 }
// placeholder-v0
{ "kind": "placeholder", "last_review_at": "…", "due_at": "…", "reps": 1, "lapses": 0 }
```

Zod schemas for these live in `packages/scheduler` and are used to parse every `state` read from the DB — a corrupt row fails loudly instead of producing a wrong schedule.

---

## 4. Invariants

These are the statements a consistency job and the test-suite check. Numbering is used in test names.

| #       | Invariant                                                                                                                                                                                                                                          |
| ------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **I1**  | `card_state(u,i)` exists ⟺ at least one `review_log` row exists for `(u,i)`                                                                                                                                                                        |
| **I2**  | **Replay equivalence:** `card_state.state` = `fold(scheduler[v].next, ordered review_log rows of (u,i))` for `v = card_state.scheduler_version`, ordered by `(reviewed_at, id)`                                                                    |
| **I3**  | `card_state.due_at = state.due_at`                                                                                                                                                                                                                 |
| **I4**  | `misconception_until IS NOT NULL` ⟺ the latest review of `(u,i)` is solo ∧ confidence `sure` ∧ ¬correct; and then equals the start of the next local day after that review                                                                         |
| **I5**  | `review_log` is append-only                                                                                                                                                                                                                        |
| **I6**  | `card_state.scheduler_version` = `scheduler_version` of the latest log row for `(u,i)`                                                                                                                                                             |
| **I7**  | `elapsed_days` = 0 for the first review of a pair; otherwise `(reviewed_at − previous.reviewed_at)/1 day`                                                                                                                                          |
| **I8**  | `grade` agrees with the mapping: ¬correct ⇒ 1; correct ∧ (confidence ∈ {think_so, no_idea} ∨ context = duel) ⇒ 2; correct ∧ sure ⇒ 3 or 4 _(valid for `mapping = spec-v1`; run nightly, not a DB constraint, because the mapping is configurable)_ |
| **I9**  | A pair has at most one `review_pending` row, and not both a pending row and a log row with the same id                                                                                                                                             |
| **I10** | Solo rows always carry confidence (enforced by the `solo_has_confidence` constraint)                                                                                                                                                               |

---

## 5. Which scheduler writes which state

| `scheduler_version` | When                                              | Notes                   |
| ------------------- | ------------------------------------------------- | ----------------------- |
| `placeholder-v0`    | Phase 1                                           | everything due in 1 day |
| `fsrs6-v1`          | Phase 2 onward                                    | default                 |
| `sm2-v1`            | evaluation; optionally selectable per user in dev |                         |

Mixed versions can coexist (different users, or different items for one user during a migration); every reader goes through `registry.get(row.scheduler_version)`, never `registry.active`.

---

## 6. Replay and rebuild

The materialised `card_state` is only valid because the scheduler is pure and the log is complete. The rebuild function proves it and is the migration tool:

```ts
// packages/revision/src/rebuild/replay.ts
async function rebuildCardState(userId: string, opts: { version?: string; tz: string }) {
  const rows = await db.reviewLog.byUserOrdered(userId); // ORDER BY item_id, reviewed_at, id
  for (const [itemId, history] of groupBy(rows, (r) => r.item_id)) {
    const sched = registry.get(opts.version ?? registry.active.version);
    let state = sched.initial();
    for (const r of history) state = sched.next(state, r.grade as Grade, r.reviewed_at); // uses the LOGGED grade
    const last = history.at(-1)!;
    const mis = last.context === "solo" && last.confidence === "sure" && !last.correct;
    await db.cardState.upsert({
      user_id: userId,
      item_id: itemId,
      scheduler_version: sched.version,
      state,
      due_at: state.due_at!,
      updated_at: last.reviewed_at,
      misconception_until: mis ? startOfNextLocalDay(last.reviewed_at, opts.tz) : null,
    });
  }
}
```

Uses:

1. **Scheduler upgrade** (`placeholder-v0 → fsrs6-v1`, later `fsrs6-v2`): run for every user, switch the registry default.
2. **Consistency job** (nightly in staging): rebuild into a temp table, diff against `card_state`; any difference is a bug (invariant I2).
3. **Recovery** from a bad deploy or manual edit.
4. **The evaluation** uses the same fold without writing ([09](09-evaluation.md) §2).

Notes: replay uses the **logged grade**, not a re-mapped one, so it never needs the latency median at the time. A grade variant for evaluation is derived from stored `(grade, confidence, correct)`: for _Sure + correct_, `grade = 4` means "was fast" ([09](09-evaluation.md) §2.3). Out-of-order timestamps (clock adjustments) are tolerated: the scheduler clamps `t ≥ 0`.

**As built (VS1, D-40).** `rebuildCardState()` reads the user's zone once (`userTimeZone()`) and writes `misconception_until = misconceptionUntilAfter(latest review, zone)`, the same function `recordReview()` uses; "unchanged" now includes that column. The zone is the user's zone **at rebuild time**. `checkCardState()` checks I4 as well as I2 and reports _"misconception_until differs from the latest review"_. Rows written before VS1 whose latest review is _Sure + wrong_ are reported until `npm run engine:rebuild` runs once (the rollout step).

---

## 7. Canonical queries

### 7.1 The user's bank (items they may be quizzed on)

```sql
WITH readable_sources AS (
  SELECT s.id FROM sources s WHERE s.owner_id = $1
  UNION
  SELECT s.id FROM sources s JOIN document_access da ON da.document_id = s.document_id WHERE da.user_id = $1
)
SELECT i.*
FROM items i
JOIN chunks c ON c.id = i.source_chunk_id
WHERE i.retired_at IS NULL
  AND ( c.source_id IN (SELECT id FROM readable_sources)
        OR EXISTS (SELECT 1 FROM card_state cs WHERE cs.user_id = $1 AND cs.item_id = i.id) );   -- items met in a duel
```

Exposed as a shared helper in `packages/db` and used by the queue, the analytics and the duel question sourcing, so there is exactly one definition of "may this user see this item". **Never** inline a different version.

### 7.2 Everything the ranker needs (one query)

```sql
SELECT cs.item_id, cs.scheduler_version, cs.state, cs.due_at, cs.misconception_until,
       i.type, i.topic_id, c.source_id
FROM card_state cs
JOIN items  i ON i.id = cs.item_id AND i.retired_at IS NULL
JOIN chunks c ON c.id = i.source_chunk_id
WHERE cs.user_id = $1;                       -- readability filter applied as in 7.1
```

### 7.3 New-item pool

```sql
SELECT i.id, i.type, i.topic_id, c.source_id
FROM items i JOIN chunks c ON c.id = i.source_chunk_id JOIN sources s ON s.id = c.source_id
WHERE i.retired_at IS NULL
  AND c.source_id IN (SELECT id FROM readable_sources)
  AND NOT EXISTS (SELECT 1 FROM card_state cs WHERE cs.user_id = $1 AND cs.item_id = i.id)
ORDER BY s.created_at DESC, c.position, i.id         -- newest source first, reading order within
LIMIT 200;
```

(`c.position` = chunk order within its source — a small ask of Anurag's `chunks` shape; fall back to `c.created_at` if absent.)

### 7.4 Others

- Latency median: [05](05-review-pipeline.md) §4.
- Workload, calibration, misconceptions: [08](08-analytics.md).

---

## 8. Retention, erasure, migrations

| Topic                             | Policy                                                                                                                                                                                                  |
| --------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Retention**                     | `review_log` is kept for the life of the account. It is the evaluation dataset and the user's own history.                                                                                              |
| **Erasure**                       | Deleting a user cascades to `review_log`, `card_state`, `exams`, `review_sessions`, `review_pending`, `revision_settings`. Nothing else holds user-identifiable review data.                            |
| **Evaluation exports**            | Use pseudonymous ids (salted hash of `user_id`); never export `response` free text.                                                                                                                     |
| **DPDP** (`mvp-spec-v0.2.md` §13) | No behavioural analytics beyond what the student sees on their own dashboard; no ads; 18+ only during the MVP (`build-plan.md` §11.3). Evaluation aggregates are computed on the consented cohort only. |
| **Migrations**                    | Drizzle migrations in `packages/db`. Adding `response` (C-1) is additive and nullable. New tables are additive. No migration rewrites `review_log`.                                                     |
| **Scheduler changes**             | New version id + `rebuildCardState`; never an in-place edit of stored states.                                                                                                                           |

---

## 9. Interaction with item reconciliation

Anurag's `ingestSource()` reports added / changed / removed chunks; Vaibhav's worker reconciles the items:

- **Removed or changed chunk, item has `review_log` history** → set `items.retired_at`. The `card_state` row **stays** (history, evaluation) but the item leaves the queue, `topic_weakness`, workload forecast, mastery and exam forecasts (all of which filter `retired_at IS NULL`).
- **Removed or changed chunk, no history** → item is deleted.
- **A student's memory does not transfer** to the replacement item even if the edit was a typo fix. Accepted for the MVP; a carry-over rule using embedding similarity is a parking-lot item.

---

## 10. Sizing

| Quantity                               | Estimate                                      |
| -------------------------------------- | --------------------------------------------- |
| Reviews per active student per day     | ≈ 30 (15-minute budget at ≈ 30 s each)        |
| `review_log` rows per student per year | ≈ 11 000 · ≈ 200 B/row ≈ 2 MB                 |
| `card_state` rows per student          | ≤ their bank: hundreds to ≈ 10 000            |
| `review_sessions`                      | 1 row/student/day; `plan` ≈ 30 entries ≈ 6 KB |

At cohort scale (tens of students) none of this needs partitioning, caching or read replicas. The indexes in §2 cover every query in the engine.
