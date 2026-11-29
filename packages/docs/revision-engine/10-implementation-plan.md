# 10 · Implementation plan

> **What this is:** the revision engine's slice of `build-plan.md` §8 and `task-distribution.md` §5, broken into concrete files, test gates and seams. **It does not replace those documents.** The phases, exit criteria and task ownership stay theirs; this adds the engine-level detail and flags where this spec adds work they don't list (§7).
> **Owner:** Vaibhav. Items marked **(A)** need something from Anurag first or give something to him.

---

## 1. Build order, phase by phase

Conventions: each task names the file(s), the spec section that defines it, and a "done when" that is a test, not a feeling. A task isn't finished until its tests are in CI.

### Phase 0 — Foundation (Vaibhav's budget in `task-distribution.md`: 1 week)

| Task                                                                                      | Files                                        | Spec                                                  | Done when                                                                                 |
| ----------------------------------------------------------------------------------------- | -------------------------------------------- | ----------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| `Scheduler` interface, `Grade`, `CardState`, registry skeleton                            | `packages/scheduler/src/{types,registry}.ts` | [04](04-scheduler.md) §2                              | types compile; registry returns a stub; `tsc --noEmit` clean                              |
| Purity + boundary lint rules                                                              | `.eslintrc`, `dependency-cruiser` config     | [02](02-architecture.md) §3, [04](04-scheduler.md) §2 | a deliberate `Date.now()` or an `import … from 'packages/db'` inside `scheduler` fails CI |
| Tables: `review_log`, `card_state` (+ **C-1** `response`), indexes, `solo_has_confidence` | `packages/db/schema/revision.ts` + migration | [03](03-data-model.md) §2.1–2.2                       | `pnpm db:migrate` on a clean DB; `REVOKE UPDATE, DELETE` applied                          |
| Contract PR for **C-1, C-2, C-3** **(A)**                                                 | `packages/db`, `packages/contracts`          | [11](11-decisions.md)                                 | both approvals — do this _first_, it blocks Phase 1                                       |
| Zod shapes + fixtures: `ReviewItemView`, `AnswerRequest`, `ReviewResult`, `SessionView`   | `packages/contracts/{review,fixtures}`       | [05](05-review-pipeline.md) §8                        | CI validates every fixture against its schema                                             |
| `docker-compose` (pgvector Postgres, RabbitMQ), staging DB/RabbitMQ, `/events` skeleton   | `docker-compose.yml`, `apps/realtime`        | `task-distribution.md` §5                             | exit criteria of Phase 0                                                                  |

### Phase 1 — Walking skeleton (budget: 2 weeks)

| Task                                                                         | Files                                   | Spec                             | Done when                                                                                                                          |
| ---------------------------------------------------------------------------- | --------------------------------------- | -------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| Placeholder scheduler (`placeholder-v0`)                                     | `scheduler/src/placeholder.ts`          | [04](04-scheduler.md) §8         | everything due in 1 day; `R = 0.9^t`; purity tests                                                                                 |
| `mapGrade` + table tests (all rows)                                          | `revision/src/grading/mapping.ts`       | [05](05-review-pipeline.md) §5   | every row of §5.1 passes; cold start ⇒ Good                                                                                        |
| MCQ grading                                                                  | `grading/gradeResponse.ts`              | [05](05-review-pipeline.md) §3   | option id compare; rejects unknown option (422)                                                                                    |
| Presentation token                                                           | `record/token.ts`                       | [05](05-review-pipeline.md) §2.2 | sign/verify; expired and forged tokens rejected; the answer is not in the payload (the item id is readable by design, see 05 §2.2) |
| `recordReview` v1 (transaction, advisory lock, idempotency, duplicate guard) | `record/{recordReview,commitReview}.ts` | [05](05-review-pipeline.md) §7   | **failed `review_log` insert leaves `card_state` unchanged**; same `reviewId` twice ⇒ one row; parallel answers serialise          |
| `canAccessSource` (owner-only) + `bank` query helper                         | `packages/db/access.ts`                 | [03](03-data-model.md) §7.1      | not-owner ⇒ no items                                                                                                               |
| `GET /api/review/next` shim, `POST /api/review/answer`                       | `apps/web/app/api/review/*`             | [05](05-review-pipeline.md) §8   | **response-body scan: no `answer`/`rubric`/`correct` in `next`**                                                                   |
| Bare review screen: confidence → options → reveal; latency measured          | `apps/web/app/review/*`                 | [05](05-review-pipeline.md) §2.3 | Playwright: full flow writes a row with confidence and `latency_ms`                                                                |
| **Lock the options/confidence UX decision**                                  | —                                       | [11](11-decisions.md) D-14       | recorded in 11                                                                                                                     |
| Start FSRS adapter + SM-2 (pure, not wired)                                  | `scheduler/src/{fsrs,sm2}.ts`           | [04](04-scheduler.md) §5, §7     | compiles; golden tests begin                                                                                                       |

**Phase 1 exit (from the build plan):** on staging a user writes a note, clicks "Generate questions", answers an MCQ with a confidence level, and the DB has a `review_log` row with confidence and latency.

### Phase 2 — Real scheduler (budget: 2.5 weeks, shared with the RabbitMQ worker, which this doc does not detail)

| Task                                                                                | Files                                           | Spec                             | Done when                                                                                                                |
| ----------------------------------------------------------------------------------- | ----------------------------------------------- | -------------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| FSRS adapter finished: fractional `t`, interval ordering rule, determinism          | `scheduler/src/fsrs.ts`                         | [04](04-scheduler.md) §5         | golden tables §4.2, §6.1–6.4 pass; **parity test vs `ts-fsrs` long-term scheduler**; property suite (≥ 1000 cases) green |
| SM-2 + 0.9^(t/I) proxy                                                              | `scheduler/src/sm2.ts`                          | [04](04-scheduler.md) §7         | golden §7.3; property tests                                                                                              |
| `rebuildCardState` + consistency checker                                            | `revision/src/rebuild/replay.ts`                | [03](03-data-model.md) §6        | invariant I2 holds on a seeded random history; checker exits non-zero on a deliberately corrupted row                    |
| Swap `placeholder-v0` → `fsrs6-v1` inside `recordReview`; run rebuild for all users | registry default + migration script             | [04](04-scheduler.md) §8         | after migration, I2 holds; review flow unchanged                                                                         |
| `review_pending`, `grade.short_answer` consumer skeleton **(A)**                    | `apps/worker/src/consumers/gradeShortAnswer.ts` | [05](05-review-pipeline.md) §8.3 | redelivery ⇒ no duplicate rows (this is the "kill the worker" exit criterion)                                            |
| Pin `ts-fsrs` exactly; renovate/dependabot rule excludes it                         | `package.json`                                  | [04](04-scheduler.md) §8         | CI fails if the version range is not exact                                                                               |

**Phase 2 exit (engine-relevant parts):** killing the worker mid-job and restarting produces no duplicate items; FSRS is live and `card_state` equals the replay of the log.

### Phase 3 — The revision engine (budget: 3.5 weeks)

| Task                                                                                                       | Files                                         | Spec                                                  | Done when                                                                           |
| ---------------------------------------------------------------------------------------------------------- | --------------------------------------------- | ----------------------------------------------------- | ----------------------------------------------------------------------------------- |
| `revision_settings`, `review_sessions` tables (**C-2**), tz utilities (`startOfNextLocalDay`, `localDate`) | `packages/db`, `revision/src/time.ts`         | [03](03-data-model.md) §2.4, §2.6                     | tz unit tests at IST and UTC boundaries                                             |
| Rolling median latency + fast/slow                                                                         | `grading/latency.ts`                          | [05](05-review-pipeline.md) §4                        | cold start (< 10) ⇒ Good; duels excluded; median excludes the current review        |
| Misconception override (`misconception_until`)                                                             | `record/commitReview.ts`                      | [05](05-review-pipeline.md) §6                        | integration: Sure+wrong on `S = 100` ⇒ due next local day although FSRS says 4 days |
| Cloze + typo matching **(A: `options.accepted[]`)**                                                        | `grading/gradeResponse.ts`                    | [05](05-review-pipeline.md) §3.1                      | table of accept/reject cases                                                        |
| Features + priority + rank                                                                                 | `queue/{features,rank}.ts`                    | [06](06-queue-ranker.md) §3–4                         | **golden test B→C→A→E→F→D**                                                         |
| Budget, selection, interleave                                                                              | `queue/{budget,select,interleave}.ts`         | [06](06-queue-ranker.md) §5–7                         | randomised invariants (≥ 3000 cases) with 0 violations                              |
| Session persistence, `next`, `extend`                                                                      | `queue/session.ts`, `/api/review/session*`    | [06](06-queue-ranker.md) §8                           | idempotent under concurrent calls; extend never repeats an item                     |
| Exam tables/API, `R_exam`, exam term, exam-due                                                             | `revision/src/exam/*`, `/api/exams*`          | [07](07-exam-mode.md) §2–4, §6                        | closed-form property test; §3.4 table reproduced                                    |
| Review screens: MCQ, cloze, short; daily session view; exam setup                                          | `apps/web/app/{review,exam}/*`                | [05](05-review-pipeline.md), [06](06-queue-ranker.md) | Playwright for all three item types                                                 |
| Short-answer path via worker **(A: `gradeShortAnswer`)**; result polling                                   | `apps/worker`, `/api/review/result/:id`       | [05](05-review-pipeline.md) §8.3                      | worker down ⇒ pending persists and completes later                                  |
| Synthetic students + `pnpm db:seed`                                                                        | `eval/synth/*`                                | [09](09-evaluation.md) §5                             | V6, V7 pass; staging dashboards populate                                            |
| LLM budget probe **(A)**                                                                                   | consumes `llmBudget.canSpend(userId,'grade')` | §6 below                                              | exhausted ⇒ 429 and no short items planned                                          |

**Phase 3 exit:** budget respected and topics interleaved; confident-but-wrong returns next day; exam mode shows per-item predicted recall; ranker golden test passes; **classmate cohort recruited and using the app**.

### Phase 4 — Analytics (budget: 1.5 weeks)

| Task                                                     | Files                                | Spec                           | Done when                                                    |
| -------------------------------------------------------- | ------------------------------------ | ------------------------------ | ------------------------------------------------------------ |
| Zod + fixtures for every analytics endpoint (**first**)  | `packages/contracts/analytics`       | [08](08-analytics.md) §8       | Anurag builds panels against fixtures                        |
| Mastery, calibration, misconceptions, workload endpoints | `revision/src/analytics/*`           | [08](08-analytics.md) §2–4, §6 | calibration golden §3.3; status-transition tests             |
| Forecast simulation + capacity search                    | `exam/{plan,forecast}.ts`            | [07](07-exam-mode.md) §5–7     | determinism; `C−1` fails / `C` passes; four fixture statuses |
| Calibration-curve panel (Vaibhav's UI)                   | `apps/web/app/dashboard/calibration` | [08](08-analytics.md) §3       | renders all three verdict fixtures                           |
| _If time allows:_ start `eval/` replay + metrics         | `eval/{replay,metrics}`              | [09](09-evaluation.md) §2–3    | V1 oracle check passes                                       |

### Phase 5 — Duels (budget: 2.5 weeks; only the call into `recordReview` is engine work)

| Task                                                                                                    | Done when                                                                                                                                          |
| ------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| Duel runtime calls `recordReview({ context:'duel', confidence:null })` ([05](05-review-pipeline.md) §9) | integration: every duel answer is a `review_log` row with `context='duel'`, moves `card_state`, and is absent from calibration and latency medians |
| Verify the §11.2 decision is still the intended one                                                     | recorded in [11](11-decisions.md)                                                                                                                  |

### Phase 6 — Evaluation and hardening (budget: 2.25 weeks)

| Task                                                            | Done when                                                 |
| --------------------------------------------------------------- | --------------------------------------------------------- |
| E1–E4 + health metrics, reports ([09](09-evaluation.md) §4, §7) | `pnpm eval:report` regenerates every number; V1–V7 in CI  |
| Load: concurrent duels                                          | a scripted run of M duels without lost or duplicated rows |
| Nightly consistency job in staging                              | zero invariant violations over the cohort                 |
| Write-up evaluation section                                     | numbers trace to `out/` files only                        |
| _Stretch:_ random matchmaking                                   | `task-distribution.md` §5 Phase 6                         |

---

## 2. One configuration object

Every tunable constant lives in `packages/revision/src/config.ts`. No constant is repeated elsewhere. A hash of this object is stored in each session's `meta` so any plan can be tied to the exact settings that produced it.

```ts
export interface RevisionConfig {
  /* shape of DEFAULT_CONFIG below */
}

export const DEFAULT_CONFIG = {
  scheduler: { active: "fsrs6-v1" },

  grading: {
    mapping: "spec-v1", // 'spec-v1' | 'blind-v0' | 'lenient-v1' | 'no-easy'        [05 §5.4]
    fastRatio: 1.0, // fast ⇔ latency ≤ fastRatio × median                    [05 §4]
    latency: { window: 50, minSamples: 10, maxMs: 120_000 },
    clozeTypoMinLen: 6, // typo tolerance applies from this canonical length       [05 §3.1]
    duplicateWindowMs: 30_000, // same item, same user, solo                              [05 §7.2]
    tokenTtlSec: 6 * 3600, //                                                         [05 §2.2]
  },

  queue: {
    rankerVersion: "ranker-v1",
    weights: { overdue: 1.0, exam: 2.0, misconception: 5.0, weakness: 1.0, coverage: 0.5 }, // [06 §4]
    overdueCap: 10, //                                                         [06 §3.1]
    newShare: 0.25,
    misconceptionReserveShare: 0.15, // [06 §6]
    coldStartReviews: 20, // < this many solo reviews ⇒ new cap lifted
    shortAnswerSessionCap: 4,
    defaultBudgetSec: 900,
    budgetBoundsSec: [300, 3600],
    feedbackSec: 10,
    costPriorSec: { mcq: 20, cloze: 20, short: 60 },
    costClampSec: [5, 120], // [06 §5]
    trimSlack: 0.15,
    newPoolLimit: 200,
    costWindow: 100,
    costPriorAvgSec: 30,
  },

  exam: {
    defaultTarget: 0.9,
    targetBounds: [0.8, 0.97],
    tauDays: 10,
    scopeShare: 0.5, //                                                         [07 §4.1]
    lapseWindow: 200,
    lapseMinSamples: 30,
    lapsePrior: 0.15, // [07 §5.3]
  },

  analytics: {
    confidenceNominal: { sure: 0.9, think_so: 0.6, no_idea: 0.25 }, // [08 §3.1]
    biasThreshold: 0.05,
    minBucketN: 10,
    minTotalN: 30,
    windowDays: 90,
    masteryBands: { strong: 0.9, ok: 0.75, weak: 0.6 },
    cacheTtlSec: 60,
  },

  defaults: { timezone: "Asia/Kolkata" }, //                                                         [11 D-22]
} as const;
```

Rules: tests inject their own config; production reads `DEFAULT_CONFIG`; changing a value that affects stored state (scheduler parameters) is a **version bump**, not a config edit ([04](04-scheduler.md) §5.6).

---

## 3. Testing strategy

### 3.1 Layers

| Layer                    | Tooling                                                                        | What lives here                                                                                                                                                               |
| ------------------------ | ------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Pure unit + golden**   | Vitest                                                                         | scheduler tables, `mapGrade`, cloze matching, features, `rank`, `select`, `interleave`, exam maths, calibration maths. No DB, no clock, no network. Fast: whole layer < 10 s. |
| **Property**             | Vitest + fast-check                                                            | scheduler properties ([04](04-scheduler.md) §9), selection invariants, closed-form exam identities, calibration decomposition                                                 |
| **Database integration** | Vitest against a real Postgres (the compose service; one schema per test file) | `recordReview` atomicity, idempotency, concurrency, invariants I1–I10, session get-or-create, `rebuildCardState` equivalence                                                  |
| **API contract**         | Vitest + Zod                                                                   | every fixture validates; `next` payload leak scan; status codes in [05](05-review-pipeline.md) §8.2                                                                           |
| **End to end**           | Playwright                                                                     | review flow for all three item types; exam setup; dashboard panels render fixtures                                                                                            |
| **Harness validity**     | Vitest on a small synthetic cohort                                             | V1–V7 ([09](09-evaluation.md) §5.3)                                                                                                                                           |

### 3.2 Rules

- **Time is injected.** Tests use a `FakeClock`; nothing reads the wall clock inside `packages/revision` or `packages/scheduler`.
- **Golden tests are version-pinned.** The scheduler goldens carry the `ts-fsrs` version and parameter hash in their header; if either changes the test fails with an instruction to regenerate deliberately (script: `pnpm test:regen-golden`, reviewed like any other change). The explainer's illustrative numbers are **not** goldens ([04](04-scheduler.md) §6.1).
- **The queue golden test is never edited to make it pass.** If the ranker output changes, that is a design change and goes through [11](11-decisions.md).
- **Randomised tests are seeded** and print the seed on failure.
- **One consistency test is permanent:** random review histories ⇒ `card_state` equals the replay (I2).
- **Fixtures are the contract.** A change to a Zod shape without its fixtures fails CI.

### 3.3 CI jobs

`typecheck` · `lint` (incl. boundary rules) · `test:unit` · `test:integration` (Postgres service) · `contracts:validate` · `e2e` (on `main` → staging) · nightly: `engine:consistency` on staging.

### 3.4 Map: where each spec section is proven

| Section                            | Test(s)                                                     |
| ---------------------------------- | ----------------------------------------------------------- |
| [04](04-scheduler.md) §4–§7        | scheduler goldens, parity, property suite, purity test      |
| [05](05-review-pipeline.md) §3, §5 | cloze table, mapping table                                  |
| [05](05-review-pipeline.md) §7     | atomicity, idempotency, concurrency, duplicate guard        |
| [05](05-review-pipeline.md) §6     | misconception integration, I4                               |
| [06](06-queue-ranker.md) §3–§7     | feature units, ranker golden, selection properties          |
| [06](06-queue-ranker.md) §8        | session integration (concurrency, extend, rollover)         |
| [07](07-exam-mode.md)              | closed form, §3 tables, plan determinism, forecast fixtures |
| [08](08-analytics.md)              | calibration golden, status transitions, exclusions, privacy |
| [09](09-evaluation.md)             | V1–V7, report determinism                                   |

---

## 4. Exit criteria → proof

| Phase | Exit criterion (`build-plan.md` §8)                             | Proven by                                      |
| ----- | --------------------------------------------------------------- | ---------------------------------------------- |
| 1     | `review_log` row with confidence + latency; `llm_usage` row     | Playwright flow + DB assertion                 |
| 2     | no duplicate items after worker kill/restart                    | integration test redelivering the same message |
| 2     | (engine) FSRS live, state equals replay                         | I2 property test + post-migration check        |
| 3     | queue respects the minute budget, interleaves topics            | selection properties; session integration      |
| 3     | confident-but-wrong returns next day regardless of FSRS         | integration with `S = 100` card                |
| 3     | exam mode shows predicted recall per item                       | API test + §3.4 table                          |
| 3     | ranker golden B→C→A→E→F→D                                       | the golden test                                |
| 3     | cohort using the app                                            | checklist item (human)                         |
| 4     | dashboard renders from real + seeded data                       | Playwright against seeded staging              |
| 5     | duel answers appear with `context='duel'` and move `card_state` | integration test                               |
| 6     | every number regenerates from one command                       | `pnpm eval:report` determinism test (V7)       |

---

## 5. Risks specific to the engine

| Risk                                                       | Likelihood / impact | Mitigation                                                                                                    |
| ---------------------------------------------------------- | ------------------- | ------------------------------------------------------------------------------------------------------------- |
| `ts-fsrs` upgrade silently changes numbers                 | medium / high       | exact pin; parity + golden tests fail loudly; upgrades = new scheduler version                                |
| Cloze false negatives punish correct answers               | high / medium       | `accepted[]` + typo rule; "bad question" report flow is a parking-lot item to prioritise if complaints appear |
| _Easy_ fires too often, inflating stability                | medium / medium     | `fastRatio` knob, `no-easy` replay arm, health metric ([09](09-evaluation.md) §4.6)                           |
| Duel pressure creates false lapses                         | medium / medium     | measure the post-duel prediction gap; fix is a mapping change, not a new path                                 |
| Bad first-day experience (empty queue, or 6 questions)     | high / high         | cold-start rule ([06](06-queue-ranker.md) §6); a designed first session                                       |
| Time-zone bugs near midnight                               | medium / medium     | tz utilities isolated and tested at boundaries; one `startOfNextLocalDay`                                     |
| Contract approvals delay Phase 1                           | medium / medium     | open the C-1..C-3 PR in Phase 0                                                                               |
| Too little data to say anything in the evaluation          | high / high         | cohort starts at the end of Phase 3; synthetic students; state limits plainly                                 |
| Forecast trusted too much                                  | medium / medium     | assumptions printed beside every forecast; lapse factor ([07](07-exam-mode.md) §5.3)                          |
| Short-answer path complexity (queue + pending + polling)   | medium / medium     | one path only (always async); `review_pending` makes state visible                                            |
| Scope creep into learned weights / personalised parameters | medium / medium     | parking lot; `build-plan.md` §12                                                                              |

---

## 6. Seams ledger with Anurag

Rule (`task-distribution.md` §4): whoever builds the shared piece ships its Zod shape and a fixture first.

### What Vaibhav gives Anurag

| Piece                                      | Consumer                                                       | Fixture                                    | Needed by        |
| ------------------------------------------ | -------------------------------------------------------------- | ------------------------------------------ | ---------------- |
| `ReviewResult` incl. `misconception` block | misconception explanation flow                                 | `review.answer.misconception.json`         | Phase 3 end      |
| Analytics endpoint shapes                  | dashboard panels (mastery, misconceptions, forecast, workload) | `analytics.*.json`, `exam.forecast.*.json` | start of Phase 4 |
| `subscribe(type, handler)` on `/events`    | "PDF ready" notification                                       | —                                          | Phase 2          |
| `canAccessSource(userId, sourceId)`        | everywhere (sharing extended by Anurag)                        | —                                          | Phase 1          |
| `bank` query helper                        | RAG scoping (same readability rule)                            | —                                          | Phase 3          |

### What Anurag gives Vaibhav

| Piece                                                                                              | Consumer                                             | Needed by                       |
| -------------------------------------------------------------------------------------------------- | ---------------------------------------------------- | ------------------------------- |
| `Item` shape incl. stable MCQ option ids, `answer_option_id`, cloze `options.accepted[]` (**C-3**) | grading, review UI                                   | Phase 1 (MCQ) / Phase 3 (cloze) |
| `gradeShortAnswer(item, text) → { correct, score, feedback }`                                      | worker consumer                                      | Phase 3                         |
| `llmBudget.canSpend(userId, feature)` (non-consuming check)                                        | 429 handling; queue omits short items when exhausted | Phase 3                         |
| `Citation` shape + `<Citation>` component                                                          | review reveal, misconception list                    | Phase 2                         |
| `topic_id` on items; `chunks.position`                                                             | exam scope, interleaving, new-pool order             | Phase 3                         |
| `document.changed` event, `ingestSource`, `generateItems`                                          | worker consumers                                     | Phase 1–2                       |
| Realtime token issue/verify                                                                        | `/events`                                            | Phase 0                         |
| Age gate (18+) on the review routes                                                                | consent                                              | Phase 0                         |

**Until the real thing lands:** fixture items; short-answer items hidden; plain-text snippet instead of `<Citation>`; untagged topics keyed by source.

---

## 7. Workload delta against `task-distribution.md`

`task-distribution.md` §2 sizes Vaibhav at ≈ 15 person-weeks, balanced against Anurag. This spec makes some work explicit that the task lists mention only implicitly (a "daily session view", a "short-answer path") and adds a few things the engine needs. Rough, in person-days, **not** applied to any other doc:

| Addition                                                    | Days    | Overlaps an existing line?                          |
| ----------------------------------------------------------- | ------- | --------------------------------------------------- |
| Presentation token + verification                           | 0.5     | no                                                  |
| `review_sessions` persistence, `extend`, lazy re-validation | 2.0     | partly ("daily session view")                       |
| `review_pending` + result polling endpoint                  | 1.0     | partly ("short-answer path")                        |
| `revision_settings` + time-zone utilities                   | 1.0     | no                                                  |
| `rebuildCardState` + nightly consistency checker            | 2.0     | no — but needed to swap the scheduler safely        |
| Forecast simulation + capacity search                       | 1.5     | partly ("analytics endpoints… retention forecast")  |
| Boundary / purity lint rules                                | 0.5     | no                                                  |
| Cloze matching with typo tolerance                          | 0.5     | partly ("review screens for all item types")        |
| **Total**                                                   | **≈ 9** | **net of overlap ≈ 5 days ≈ +1 person-week** (±0.5) |

So Vaibhav's side lands near **16 person-weeks** if nothing else moves. That is a flag for the two of you, not a request to cut scope: you decide whether to absorb it in Phase 2's slack (`task-distribution.md` notes Vaibhav is deliberately lighter there while learning RabbitMQ), or to rebalance with Anurag's list. Nothing in `task-distribution.md` has been edited.

---

## 8. Working agreements for this package

- Every PR touching `packages/db` or `packages/contracts` needs both approvals (existing rule).
- A new constant goes in `config.ts` with a doc reference; no magic numbers in logic.
- Nothing writes `review_log` / `card_state` outside `record/` and `rebuild/` (lint-enforced).
- Spec changes are made in these docs **in the same PR** as the code; a divergence found while building is recorded in [11](11-decisions.md) rather than silently coded around.
- The golden tests are changed only by a PR whose description explains why the design changed.
