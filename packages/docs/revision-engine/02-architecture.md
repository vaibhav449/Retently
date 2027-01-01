# 02 · Architecture

> How the revision engine is put together: what runs where, which package may call which, how a request moves through the system, and what happens when something breaks.
> Conceptual flow is in [01](01-overview.md). Formulas are in [04](04-scheduler.md)–[07](07-exam-mode.md). Tables are in [03](03-data-model.md).

---

## 1. The engine at a glance

```
 notes / PDF ──▶ [Anurag: ingest] ──▶ chunks ──▶ items  ·················································┐
                                                                                                          ▼
 revision_settings ─┐                    ┌────────────────────── packages/revision ──────────────────────────────┐
 exams ─────────────┼───────────────────▶│ queue     features → rank → select → trim → interleave ──▶ review_sessions
 card_state ─────────┘ (read)            │                                                                       │
                                         │ record    confidence × correct × speed ──▶ grade                      │
 student answer ───────────────────────▶ │            └─▶ scheduler.next()  (pure, packages/scheduler)           │
                                         │                  └─▶ review_log + card_state  — ONE transaction       │
                                         │ exam      R(exam date) per item · forecast simulation                 │
                                         │ analytics mastery · calibration · misconceptions · forecasts ─────────┼──▶ dashboard
                                         └───────────────────────────────────────────────────────────────────────┘
```

Nearly the whole system either **produces `review_log` rows** (one write path) or **reads them** (queue, exam, analytics, evaluation). That asymmetry drives most design decisions below.

---

## 2. Runtime view — what runs where

The build plan fixes three deployable apps; the engine adds no fourth. It is a **library** (`packages/revision`) called from all three, which is the "apps are thin, packages hold the logic" rule (`build-plan.md` §6).

```mermaid
flowchart LR
  subgraph Client
    B["Browser<br/>review screen · exam setup · dashboard"]
  end
  subgraph Apps
    W["apps/web  (Next.js)<br/>/api/review/* · /api/exams/* · /api/analytics/*"]
    RT["apps/realtime<br/>/events · duel runtime"]
    WK["apps/worker<br/>consumer: grade.short_answer"]
  end
  subgraph Packages
    REV["packages/revision"]
    SCH["packages/scheduler<br/>pure"]
    DBP["packages/db"]
    CON["packages/contracts"]
    GSA["gradeShortAnswer<br/>(Anurag, injected)"]
  end
  PG[("Postgres<br/>+ pgvector")]
  MQ{{"RabbitMQ"}}
  B -->|HTTPS| W
  B <-->|"WS /events"| RT
  W --> REV
  RT --> REV
  WK --> REV
  REV --> SCH
  REV --> DBP
  REV --> CON
  DBP --> PG
  W -->|"publish grade.short_answer"| MQ
  MQ --> WK
  WK --> GSA
  WK -->|"publish grade.completed"| MQ
  MQ --> RT
```

| App          | Engine responsibilities                                                                                                                                                     |
| ------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **web**      | All request/response endpoints: session, next, answer, exams, forecast, analytics. Verifies tokens and sessions, then calls `packages/revision`. Contains no scoring logic. |
| **realtime** | The duel server calls `recordReview({ context: 'duel' })`. Forwards `grade.completed` events to the student's `/events` socket.                                             |
| **worker**   | Consumes `grade.short_answer`: calls the injected `gradeShortAnswer`, then `recordReview({ pregraded })`, then publishes `grade.completed`.                                 |

**The queue stays out of the realtime path.** MCQ and cloze answers, `next`, the forecast and every dashboard request are plain HTTP + Postgres. RabbitMQ is used for exactly one thing in this engine: short-answer grading, which waits on an LLM (`mvp-spec-v0.2.md` §11).

---

## 3. Package architecture and dependency rules

```mermaid
flowchart TD
  apps["apps/web · apps/realtime · apps/worker"]
  eval["eval/"]
  revision["packages/revision"]
  scheduler["packages/scheduler<br/>(imports nothing from the repo)"]
  db["packages/db"]
  contracts["packages/contracts"]
  ingest["packages/ingest (Anurag)"]
  llm["packages/llm (Anurag)"]
  apps --> revision
  apps --> contracts
  apps --> db
  eval --> revision
  eval --> scheduler
  eval --> db
  revision --> scheduler
  revision --> db
  revision --> contracts
  ingest --> llm
  ingest --> db
  ingest --> contracts
```

Absent edges are the rules: `scheduler` has no outgoing edges, `revision` has no edge to `llm` or `ingest`, and `ingest` has no edge to `revision`.

**Enforced in CI** (`eslint-plugin-boundaries` or `dependency-cruiser`), not left to review:

| Rule                                                                                                                                         | Why                                                                                                                                        |
| -------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| `scheduler` imports **nothing** from the repo, and no Node I/O modules                                                                       | Purity ([04](04-scheduler.md) §2)                                                                                                          |
| `revision` never imports `llm` or `ingest`                                                                                                   | Their functions arrive through `Deps` (dependency injection), so `revision` is testable without an LLM and cannot spend budget by accident |
| `ingest` never imports `revision`                                                                                                            | Content generation has no knowledge of scheduling; the seam is the `items` table                                                           |
| `apps/*` contain no domain logic: a handler parses input, calls one `revision` function, shapes output                                       | Same code serves HTTP, the duel server and the worker                                                                                      |
| Only `revision/record` and `revision/rebuild` may write `review_log` / `card_state`                                                          | One write path ([03](03-data-model.md) §1); enforced by a lint rule banning those table names elsewhere, plus a DB grant for the app role  |
| `eval/` reads the DB read-only and never calls `recordReview` — except the synthetic-student generator, which does so with an injected clock | Evaluation must not alter what it measures                                                                                                 |

### Why a library and not a "revision service"

A separate service would add a network hop on every answer, a second deployment, and an auth boundary, to isolate code that is already isolated by the dependency rules above. Three apps need the same logic; one package gives it to all three with no RPC. If the engine ever needs independent scaling, the package boundary is where it would be cut.

---

## 4. Module map

```
packages/scheduler/src/
  types.ts           Grade, CardState, Scheduler                     [04 §2]
  fsrs.ts            FSRS-6 adapter around ts-fsrs primitives        [04 §5]
  sm2.ts             SM-2 + 0.9^(t/I) retrievability proxy           [04 §7]
  placeholder.ts     Phase-1 scheduler
  registry.ts        version id -> implementation

packages/revision/src/
  config.ts          RevisionConfig (all tunable constants, one place)           [10 §2]
  grading/
    gradeResponse.ts   MCQ / cloze correctness (local)                           [05 §3]
    latency.ts         rolling median per (user, type)                           [05 §4]
    mapping.ts         mapGrade() — pure                                         [05 §5]
  record/
    recordReview.ts    public entry; grades then commits                         [05 §7]
    commitReview.ts    the transaction
  queue/
    features.ts  rank.ts  select.ts  interleave.ts  budget.ts   pure              [06]
    session.ts         buildSession / nextInSession / extendSession (IO)
  exam/
    rexam.ts           R_exam, shortfall, exam term (pure)                         [07 §2–4]
    plan.ts            simulatePlan, requiredCapacity (pure)                       [07 §5]
    forecast.ts        loads data, calls plan, shapes ExamForecast
  analytics/
    mastery.ts  calibration.ts  misconceptions.ts  workload.ts  forecast.ts        [08]
  rebuild/
    replay.ts          rebuildCardState, consistency check                         [03 §6]
  index.ts           the only public surface
```

Purity is a property of directories, not of intent: `grading/mapping`, `queue/{features,rank,select,interleave,budget}`, `exam/{rexam,plan}`, and the arithmetic in `analytics/*` are pure functions of their arguments and are tested without a database. IO lives in `record/commitReview`, `queue/session`, `exam/forecast`, `rebuild`, and the data-loading halves of `analytics/*`.

---

## 5. Key request flows

Short-answer grading (the one asynchronous path) is drawn in [05](05-review-pipeline.md) §8.3.

### 5.1 Starting the day — session build and first item

```mermaid
sequenceDiagram
  participant UI as Browser
  participant API as web /api/review
  participant Q as revision/queue
  participant DB as Postgres
  UI->>API: POST /session
  API->>DB: SELECT review_sessions WHERE user, local_date
  alt no plan yet today
    API->>Q: buildSession(user, now)
    Q->>DB: card_state + items, new pool, exams, settings, cost stats
    Note over Q: features, rank, select, trim, interleave (all pure)
    Q->>DB: INSERT review_sessions (plan with features)
  end
  API-->>UI: SessionView
  UI->>API: GET /next
  API->>DB: plan, then skip answered / pending / retired
  API-->>UI: ReviewItemView + presentation_token (no answer inside)
```

### 5.2 Answering — the write path

```mermaid
sequenceDiagram
  participant UI as Browser
  participant API as web /review/answer
  participant R as revision.recordReview
  participant S as scheduler (pure)
  participant DB as Postgres
  UI->>API: token + confidence + response + client latency
  API->>API: verify HMAC token, clamp latency
  API->>R: recordReview(input)
  R->>DB: item access and not retired, then latency median
  R->>DB: BEGIN, advisory lock (user, item)
  R->>DB: idempotency check, 30 s duplicate guard
  R->>DB: SELECT card_state
  R->>R: grade correctness, mapGrade
  R->>S: next(state, grade, now)
  S-->>R: new CardState
  R->>DB: INSERT review_log, UPSERT card_state
  R->>DB: COMMIT
  R-->>API: ReviewResult
  API-->>UI: reveal, citation, grade, next due, misconception?
```

### 5.3 Exam forecast

```mermaid
sequenceDiagram
  participant UI as Dashboard
  participant API as web /api/exams/:id/forecast
  participant F as revision/exam
  participant DB as Postgres
  UI->>API: GET forecast
  API->>F: forecast(exam, now)
  F->>DB: in-scope items + card_state, lapse rate, avg cost, settings
  Note over F: R_exam per item, then simulatePlan with binary search (pure)
  F-->>API: ExamForecast
  API-->>UI: JSON (cached 10 min per exam, day and state hash)
```

### 5.4 A duel answer

> **Changed on 2027-01-01 (D-67):** duels were built without this. Their answers stay in `duel_answers` and never reach `recordReview()`; see the [quiz-duel plan](../features/quiz-duel/IMPLEMENTATION_PLAN.md). The text below is the earlier design.

```mermaid
sequenceDiagram
  participant P as Player browser
  participant RT as realtime duel runtime
  participant R as revision.recordReview
  participant DB as Postgres
  P->>RT: duel.answer (option)
  RT->>RT: server clock: latency, score, turn state
  RT->>R: recordReview(context duel, confidence null, reviewId new)
  R->>DB: same transaction as solo
  R-->>RT: ReviewResult
  RT-->>P: duel.result (+ both scores)
```

The duel runtime owns turns and scoring; the engine owns what an answer does to memory. They share one function and nothing else.

---

## 6. Who writes and who reads what

|                                         | `items` | `card_state` | `review_log`            | `exams` | `review_sessions` | `review_pending` | `revision_settings` |
| --------------------------------------- | ------- | ------------ | ----------------------- | ------- | ----------------- | ---------------- | ------------------- |
| **`record/commitReview`**               | R       | **W**        | **W**                   |         |                   | W (delete)       | R                   |
| **`rebuild`**                           |         | **W**        | R                       |         |                   |                  | R                   |
| **`queue/session`**                     | R       | R            | R (cost stats, latency) | R       | **W**             | R                | R                   |
| **`exam/*`**                            | R       | R            | R (lapse rate)          | R       |                   |                  | R                   |
| **`analytics/*`**                       | R       | R            | R                       | R       |                   |                  | R                   |
| **exam API**                            |         |              |                         | **W**   |                   |                  |                     |
| **answer API (short)**                  | R       |              |                         |         |                   | **W**            |                     |
| **Anurag's ingestion / reconciliation** | **W**   |              |                         |         |                   |                  |                     |
| **`eval/`**                             | R       | R            | R                       |         |                   |                  |                     |

---

## 7. Concurrency and consistency

| Concern                                | Mechanism                                                                                                                     |
| -------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| Two answers to the same item at once   | `pg_advisory_xact_lock` on `(user, item)` inside the transaction; second waits, sees the first's result                       |
| Retried or double-clicked submit       | `review_log.id` primary key = token `rid`; idempotency check inside the lock; replay returns the stored result                |
| Two tabs answering one question        | 30 s duplicate guard → 409                                                                                                    |
| Two simultaneous `POST /session` calls | `UNIQUE (user_id, local_date)`; `INSERT … ON CONFLICT DO NOTHING`, then re-select                                             |
| Two simultaneous `extend` calls        | row lock on the session (`SELECT … FOR UPDATE`), then append                                                                  |
| Log and state diverging                | single transaction; nightly consistency job rebuilds and diffs (invariant I2, [03](03-data-model.md) §4)                      |
| Short-answer redelivery                | idempotency key + `review_pending` row deleted in the commit transaction                                                      |
| Read-your-writes after an answer       | The response is built from the committed values; the next `GET /next` reads `review_log` for progress, so it sees the new row |

Isolation level: `READ COMMITTED` is sufficient. Every invariant is protected by a lock, a unique key, or a single-statement upsert, never by a read-then-write race.

---

## 8. Failure modes

| Failure                                                     | User-visible effect                  | Behaviour                                                                                                                                 |
| ----------------------------------------------------------- | ------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------- |
| Postgres unavailable                                        | review and dashboard unavailable     | 503; nothing is cached or buffered client-side as a "pending answer" — a lost answer is preferable to a duplicate or mis-ordered one      |
| `card_state` row fails Zod parsing / scheduler throws       | that one item cannot be scored       | the item is skipped in the queue, error logged with ids, nothing written; the consistency job flags it; `rebuildCardState` repairs        |
| LLM budget exhausted (Anurag's wrapper)                     | short-answer items unavailable today | queue stops planning them; `429` on submit; MCQ/cloze unaffected                                                                          |
| LLM provider down                                           | short-answer grading fails           | worker retries with backoff, then dead-letters; `review_pending.status = 'failed'`; UI offers retry; nothing recorded                     |
| RabbitMQ down                                               | short-answer submit fails            | `503` for short answers only; everything else works                                                                                       |
| Worker down                                                 | grading delayed                      | `review_pending` stays `queued`; the UI polls `GET /review/result/:id`; processing resumes on restart, idempotently                       |
| WebSocket down                                              | no push of `grade.completed`         | UI falls back to polling the result endpoint                                                                                              |
| Presentation token expired/forged                           | answer rejected                      | 400; the item is simply re-served                                                                                                         |
| Scheduler version of a stored state unknown to the registry | that item unusable                   | treated like a corrupt row; deploys must never remove a version still referenced (checked in CI by scanning `DISTINCT scheduler_version`) |
| Deploy mid-session                                          | none                                 | plan is persisted; tokens are stateless and survive restarts as long as the secret is unchanged                                           |
| Clock skew on the server                                    | wrong `reviewed_at`                  | one NTP-synced clock source; `t` clamped at 0 in the scheduler; replay orders by `(reviewed_at, id)`                                      |

**Fail closed on writes, fail soft on reads.** An uncertain answer is rejected rather than recorded wrongly; a stale dashboard is merely stale.

---

## 9. Observability

Structured JSON logs (no free-text student answers in logs):

| Event                 | Fields                                                                                                                              |
| --------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| `session.built`       | user, local_date, N, pool sizes (due / misconception / exam-due / new), backlog, selected, duration_ms, ranker_version, config_hash |
| `review.committed`    | review_id, item_type, context, grade, misconception, latency_ms, duration_ms, idempotent_replay                                     |
| `review.rejected`     | reason (duplicate / retired / access / token)                                                                                       |
| `forecast.computed`   | exam_id, items, status, duration_ms                                                                                                 |
| `consistency.checked` | users checked, mismatches (alert if > 0)                                                                                            |

Metrics worth a dashboard in staging from Phase 3: answers/day, p95 commit time, p95 session-build time, share of _Easy_ among _Sure + correct_, misconception rate, lapse rate, short-answer queue depth and dead-letter count, invariant-I2 mismatches.

---

## 10. Security and privacy

| Concern                                        | Control                                                                                                                                           |
| ---------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| Answer leakage before submit                   | `GET /next` returns no `answer`, `rubric` or `correct`; contract test scans the payload ([05](05-review-pipeline.md) §12)                         |
| Answering items never shown / replay by others | HMAC-signed presentation token bound to `(user, item, session)`, 6 h expiry                                                                       |
| Reading other students' data                   | every handler takes `user_id` from the authenticated session, never from the body; all queries filter by it                                       |
| Quizzing on content the user cannot read       | single `bank` definition ([03](03-data-model.md) §7.1) used by queue, analytics and duels                                                         |
| Log tampering                                  | app role has no `UPDATE`/`DELETE` on `review_log`                                                                                                 |
| Brute-force answer guessing                    | rate limit on `/review/answer` (60/min/user); duplicate guard                                                                                     |
| DPDP                                           | 18+ only during the MVP; no behavioural analytics beyond the user's own dashboard; no advertising; erasure by cascade ([03](03-data-model.md) §8) |
| Secrets                                        | `REVIEW_TOKEN_SECRET` in the environment; rotation = accept `kid` old+new for 6 h                                                                 |

---

## 11. Scale notes

Order of magnitude: tens to low hundreds of users, ≈ 30 answers per user per day, ≤ 10 k `card_state` rows per user. At that size:

- A session build loads one user's rows and computes in memory: ~10 ms of compute, one round trip for the main query.
- A commit is two statements in a short transaction plus one median query.
- No Redis, no precomputed aggregates, no background scoring job, no partitioning.

What would be the first thing to change under load: the latency-median query (cache per `(user, type)`, already planned) and the analytics endpoints (cache per user per hour). Neither needs a new component.
