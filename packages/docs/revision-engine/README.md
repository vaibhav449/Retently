# Revision Engine — Build Spec

> **Status:** draft v1 · **Date:** 2026-10-14 · **Owner:** Vaibhav Chaubey · **Seams with:** Anurag Deshmukh
> **What this is:** the implementation-level specification of the revision engine — architecture, data model, every formula, the full request flows, the test gates, and the phase-by-phase build order. It is the document you build from.
> **What it builds on:** `../mvp-spec-v0.2.md` (what and why) · `../build-plan.md` (stack, phases, exit criteria) · `../task-distribution.md` (who builds what) · `../revision-engine-explained.md` (first-principles teaching text).
> **Verified, not assumed:** FSRS numbers in these docs were produced by running `ts-fsrs@5.4.2`; the queue ranker's golden ordering and the selection and interleaving invariants were run on a reference prototype (0 violations over 3 000 randomised cases). Where that work contradicted an older doc, the contradiction is recorded in [11](11-decisions.md).

---

## The engine in one paragraph

Every answer a student gives — in a solo session or a duel — goes through **one function, `recordReview()`**. It grades **correctness objectively**, combines it with the **confidence the student stated before the reveal** and how fast they were, and maps the result to an **FSRS grade**. A **pure scheduler** turns `(memory state, grade, time)` into a new memory state and a due date. The new state and an **append-only log row** are committed in **one transaction**. Everything else — tomorrow's queue, exam forecasts, the dashboard, the evaluation — is a _read_ over that log. A _Sure + wrong_ answer additionally sets a misconception flag that forces the item into the next day's queue. The daily queue is **bounded by a time budget**, ranked by a five-term priority formula, and interleaved by topic.

```
 items ──▶ queue: features → rank → select (time budget) → interleave ──▶ today's session
                                                                                │
 student: confidence (before reveal) → answer ──▶ grade correctness             ▼
                                                    └▶ map to FSRS grade ──▶ scheduler.next()  (pure)
                                                                                │
                                         review_log (append-only) + card_state — ONE transaction
                                                                                │
        ┌──────────────────────┬────────────────────┬────────────────────┐     reads
   tomorrow's queue     exam forecast       dashboard panels       evaluation / replay
```

---

## Reading order

| #   | Doc                                              | Answers                                                                          | Read it if you…                           |
| --- | ------------------------------------------------ | -------------------------------------------------------------------------------- | ----------------------------------------- |
| 01  | [Overview](01-overview.md)                       | What are we building, what are the rules, how does one day flow?                 | are new to the engine                     |
| 02  | [Architecture](02-architecture.md)               | What runs where, who may call whom, request sequences, failure modes             | are wiring services or reviewing design   |
| 03  | [Data model](03-data-model.md)                   | Tables, constraints, indexes, invariants, replay, canonical queries              | touch the database                        |
| 04  | [Scheduler](04-scheduler.md)                     | FSRS-6 formulas, the `Scheduler` interface, SM-2, worked examples, tests         | build or review the scheduler             |
| 05  | [Review pipeline](05-review-pipeline.md)         | Confidence → grade, misconceptions, the transaction, the API                     | build the write path or the review screen |
| 06  | [Queue ranker](06-queue-ranker.md)               | Features, priority, time budget, selection, interleaving, sessions, golden test  | build the daily queue                     |
| 07  | [Exam mode](07-exam-mode.md)                     | `R_exam`, closed forms, exam term, forecast simulation, corrections              | build exam mode or its panel              |
| 08  | [Analytics](08-analytics.md)                     | The five panels: formulas, queries, response shapes, fixtures                    | build endpoints or panels (Anurag)        |
| 09  | [Evaluation](09-evaluation.md)                   | Replay harness, metrics, experiments E1–E5, synthetic students, cohort           | build `eval/` or write the report         |
| 10  | [Implementation plan](10-implementation-plan.md) | Per-phase tasks with files and "done when", config, tests, seams, workload delta | plan the work                             |
| 11  | [Decisions](11-decisions.md)                     | Every deviation and correction, contract changes, open questions                 | want to challenge a choice                |

**Minimum to start building Phase 1:** 01, 03 (§2.1–2.2), 05, and 04 §2. Then read the rest as each phase arrives.

---

## Formulas on one screen

Defaults for scheduler `fsrs6-v1` and `RevisionConfig`. The source of truth for each line is the doc named at its end; if they ever disagree, the linked doc wins.

```
Forgetting curve   R(t, S) = (1 + 0.98035 · t/S) ^ (−0.1542)          R(0)=1 · R(S,S)=0.9                        04 §4.1
Interval           I = clamp(round(S), 1, 365) days                   at 90 % retention, then ordering rule      04 §5.4
First review       S0 = 0.212 / 1.293 / 2.307 / 8.296                 Again / Hard / Good / Easy                 04 §4.2
On success         S' = S · (1 + e^1.8722 · (11−D) · S^−0.1666 · (e^{0.796(1−R)} − 1) · h · b)   h=0.60 Hard, b=1.87 Easy   04 §4.4
On lapse           S' = min( S , 1.4835 · D^−0.0614 · ((S+1)^0.2629 − 1) · e^{1.6483(1−R)} )                       04 §4.5

Grade              Sure ✓ fast → Easy · Sure ✓ → Good · Think so/No idea ✓ → Hard · ✗ → Again                      05 §5.1
Misconception      solo ∧ Sure ∧ wrong  ⇒  due no later than the start of the next local day                        05 §6

Priority           1·min(overdue,10) + 2·exam + 5·misconception + 1·weakness + 0.5·coverage                         06 §4
  overdue          max(0, days past due) / S
  weakness         1 − mean R of the topic's seen items
Slots              N = floor(budget_sec / avg_cost_sec)               900 / 30 = 30                              06 §5
Selection          new ≤ 25 % of N, only in slots old items don't need · 15 % misconception reserve               06 §6

Exam               R_exam = R(exam_at − last_review, S)               safe at target 0.9  ⇔  S ≥ days from last review to exam   07 §2
Exam term          exp(−days/10) · (0.5 + 0.5 · max(0, T − R_exam)/T)                                              07 §4.1
Calibration        Brier = REL − RES + UNC ;  bias = Σ (n_k/N)(p_k − acc_k) ;  p = 0.90 / 0.60 / 0.25              08 §3
```

---

## Three things to know before you start

1. **Three small contract changes need both of your approvals before Phase 1** — `review_log.response`, three new revision tables, and a few `Item` fields. They are additive. Open one PR in Phase 0: [11](11-decisions.md) §3.
2. **This spec corrects some numbers and claims in the older docs.** Most important: the FSRS formula in the explainer is the older FSRS-4 form; real FSRS-6 values differ (e.g. first _Good_: `S = 2.307`, not 3.2); and "exam mode pulls just-reviewed items forward" is wrong at the default target. Full list: [11](11-decisions.md) §2. Nothing in the older docs was edited.
3. **It adds roughly one person-week to Vaibhav's side** of `task-distribution.md`, net of overlap — [10](10-implementation-plan.md) §7. That is flagged for you to rebalance or absorb, not applied.

---

## Glossary

| Term                           | Meaning                                                                                             |
| ------------------------------ | --------------------------------------------------------------------------------------------------- |
| **Again / Hard / Good / Easy** | FSRS grades 1–4                                                                                     |
| **Bank**                       | the items a student may be quizzed on: from sources they can read, plus items met in a duel         |
| **Card state**                 | a student's memory of one item: `(D, S, last review, due date, …)` in `card_state`                  |
| **Context**                    | `solo` or `duel`; recorded on every review                                                          |
| **Coverage debt**              | priority feature that is 1 for never-reviewed items                                                 |
| **D — difficulty**             | how inherently hard an item is _for this student_, 1–10                                             |
| **Exam-due**                   | in an exam's scope and below the exam's retention target now (non-empty only when the target > 0.9) |
| **FSRS**                       | Free Spaced Repetition Scheduler; we use version 6 via `ts-fsrs`                                    |
| **Interleaving**               | alternating topics within a session instead of blocking by topic                                    |
| **Misconception**              | a solo answer that was _Sure_ and wrong                                                             |
| **Old / new pool**             | items with / without a `card_state` row                                                             |
| **Plan**                       | the persisted ordered list of items for one local day, with the features that placed each           |
| **R — retrievability**         | probability of recall at a given time; computed, never stored                                       |
| **Ramp**                       | `exp(−days to exam / 10)`; how much an exam matters at its current distance                         |
| **Reserve**                    | slots guaranteed to misconception retests (15 % of the session)                                     |
| **S — stability**              | days for recall to fall from 100 % to 90 %                                                          |
| **Scheduler version**          | id of the exact algorithm + parameters that produced a state (`fsrs6-v1`, …)                        |
| **Session**                    | one local day's plan plus progress                                                                  |
| **Shortfall**                  | `max(0, target − R_exam)`                                                                           |
| **Slots (N)**                  | how many items fit the day's time budget                                                            |

---

## Viewing the diagrams

Diagrams are [Mermaid](https://mermaid.js.org/). GitHub and most Markdown hosts render them natively. In VS Code, install **Markdown Preview Mermaid Support** (`bierner.markdown-mermaid`) to see them in the built-in preview; otherwise they appear as code blocks. The one-page ASCII sketches in this README and in [02](02-architecture.md) §1 read fine in any viewer.
