# 01 · Overview — goals, principles and the end-to-end flow

> **Audience:** anyone who needs the whole picture before reading a detailed spec. Start here, then follow the links.
> **Intuition for the underlying science** (forgetting curve, why spacing works) is in [revision-engine-explained.md](../revision-engine-explained.md) §1–§3. This doc does not repeat it; it says what we are building and how the pieces connect.

---

## 1. Purpose

> "The editor is the surface. The revision engine is the product." — `mvp-spec-v0.2.md` §2

The engine turns a student's notes and PDFs into a **personalised revision schedule**. Every day it decides _what to revise_, tests **both what the student remembers and how sure they were**, catches the things they believe but have wrong, and — when an exam is set — shows where they stand and what it takes to be ready.

It is the only part of the product with a real algorithm, real data, and something to evaluate in the write-up.

### What the engine promises the student

| Promise                                                                     | Delivered by                                                                      |
| --------------------------------------------------------------------------- | --------------------------------------------------------------------------------- |
| "Today's session fits the time I have."                                     | hard time budget, [06](06-queue-ranker.md) §5                                     |
| "It brings things back just before I'd forget them."                        | FSRS scheduling, [04](04-scheduler.md)                                            |
| "It catches what I'm confidently wrong about, and brings it back tomorrow." | confidence-before-reveal + misconception override, [05](05-review-pipeline.md) §6 |
| "I can see how ready I am for my exam and what to do about it."             | exam forecast, [07](07-exam-mode.md)                                              |
| "I can see how well I know my own mind."                                    | calibration curve, [08](08-analytics.md) §3                                       |

---

## 2. Scope

### In the engine

- Per-item memory model (FSRS-6) and a second scheduler (SM-2) behind the same interface
- Review pipeline: confidence capture, objective grading, signal→grade mapping, misconception detection, the single write path
- Daily queue: ranking, time budget, mix, interleaving, persisted session
- Exam mode: predicted recall on exam day, exam-aware ranking, capacity forecast
- Analytics aggregation behind the dashboard (the calibration panel's UI is Vaibhav's; the other panels' UI is Anurag's)
- Synthetic-student generator and the evaluation harness

### Not in the engine

| Not here                                                         | Where it lives                                                  |
| ---------------------------------------------------------------- | --------------------------------------------------------------- |
| Parsing, chunking, embeddings, **creating** items, topic tagging | Anurag — `packages/ingest`                                      |
| LLM wrapper, budgets, short-answer **grading function**          | Anurag — `packages/llm`, `gradeShortAnswer`                     |
| RAG teaching bot and the misconception _explanation_ UI          | Anurag                                                          |
| Duel lobby, turns, scoring, matchmaking                          | Vaibhav, but a separate feature; it only _calls_ `recordReview` |
| Auth, editor, collaboration, ghost text                          | Anurag                                                          |

### Non-goals (deliberate)

- **Learned queue weights.** `w1..w5` are hand-set constants. The data to learn them is logged ([06](06-queue-ranker.md) §10) but fitting them is a parking-lot item.
- **Per-user FSRS parameter fitting.** Needs ~1 000+ reviews per user; default parameters are used ([04](04-scheduler.md) §10).
- **In-session relearning loops** (re-asking a failed card minutes later). Failed items return the next day ([11](11-decisions.md) D-07).
- **Cross-student priors or collaborative filtering.** Each student's memory model is theirs.
- **Scanned PDFs, OCR, non-text items.** Content-side, out of scope.
- **Anything that tracks behaviour beyond the student's own dashboard** (DPDP, `mvp-spec-v0.2.md` §13).

---

## 3. Design principles

These are the rules the rest of the spec follows. When a detail is ambiguous, resolve it in favour of the lower-numbered principle.

| #      | Principle                                                  | What it means in practice                                                                                                                                                                                                         |
| ------ | ---------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **P1** | **Capture before intelligence**                            | `review_log` rows with `confidence` and `latency_ms` are written from the very first review (Phase 1), long before anything uses them. A review that wasn't logged is evaluation data that can never be recovered.                |
| **P2** | **One write path**                                         | Every answer — solo or duel, MCQ or short answer — goes through `recordReview()`. It writes `review_log` and `card_state` in one transaction. No other code writes those tables.                                                  |
| **P3** | **A pure core**                                            | The scheduler, grade mapping, ranker, selection, interleaving and exam maths are deterministic functions of their arguments. Time is injected, never read. This is what makes replay, evaluation and synthetic students possible. |
| **P4** | **The log is the truth; state is a cache**                 | `card_state` = `fold(scheduler.next, review_log)`. It can be dropped and rebuilt. Upgrading a scheduler is a rebuild, not a migration of numbers.                                                                                 |
| **P5** | **Two independent signals**                                | _Confidence_ is asked **before** the reveal and is self-reported; _correctness_ is graded objectively and is never self-reported. Their cross-product is what exposes "confident and wrong".                                      |
| **P6** | **Budget before ranking**                                  | Time is the scarce resource, not items. The session is sized by minutes first, then filled in priority order. An unbounded backlog is what makes students quit.                                                                   |
| **P7** | **Items belong to content; memory belongs to the student** | `items` have no `user_id`. A student's relationship to an item is a `card_state` row. Shared notes and duels then work without special cases.                                                                                     |
| **P8** | **Explainable and honest**                                 | Every plan entry stores the features that put it there. Every forecast lists its assumptions. Evaluation reports limits plainly instead of overclaiming.                                                                          |

---

## 4. The end-to-end flow

```mermaid
flowchart TD
  subgraph A["Content (Anurag)"]
    N["Notes / PDFs"] --> I["Ingest: parse, chunk, embed"]
    I --> IT["Items: MCQ, cloze, short answer<br/>one per chunk, cached"]
  end
  subgraph B["Revision engine (Vaibhav)"]
    Q["1 Build today's session<br/>rank, budget, mix, interleave"]
    V["2 Review one item<br/>confidence before reveal, then answer"]
    G["3 Grade correctness + map to FSRS grade"]
    C["4 Commit in one transaction<br/>review_log + card_state"]
    X["5 Fan-out: everything else reads the log"]
  end
  IT --> Q
  EX["Exam date + scope"] --> Q
  Q --> V --> G --> C --> X
  X -->|"card_state drives tomorrow"| Q
  X --> AN["Analytics: mastery, calibration,<br/>misconceptions, forecasts"]
  X -->|"misconception"| TB["Teaching bot explanation (Anurag)"]
  X --> EV["Evaluation: replay through FSRS vs SM-2"]
  DU["Duel answers"] --> G
```

| Step                | Trigger                                | Input                                  | Output                                                                       | Spec                                                                                           |
| ------------------- | -------------------------------------- | -------------------------------------- | ---------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| **0 Item supply**   | note saved / PDF uploaded              | chunks                                 | `items` rows                                                                 | Anurag                                                                                         |
| **1 Session build** | first open of the day                  | `card_state`, new items, exams, budget | persisted plan with features                                                 | [06](06-queue-ranker.md)                                                                       |
| **2 Presentation**  | student opens the next item            | plan entry                             | item view + signed token (no answer)                                         | [05](05-review-pipeline.md) §2                                                                 |
| **3 Answer**        | student picks confidence, then answers | token, confidence, response, latency   | `correct`, `grade`, `misconception`                                          | [05](05-review-pipeline.md) §3–§6                                                              |
| **4 Commit**        | immediately                            | all of the above                       | one `review_log` row, one `card_state` row, in a single transaction          | [05](05-review-pipeline.md) §7                                                                 |
| **5 Fan-out**       | continuous                             | the log                                | tomorrow's queue, dashboards, exam forecast, explanation trigger, evaluation | [06](06-queue-ranker.md), [07](07-exam-mode.md), [08](08-analytics.md), [09](09-evaluation.md) |
| **Duel**            | duel answer                            | server-measured answer                 | same step 4 with `context = 'duel'`                                          | [05](05-review-pipeline.md) §9                                                                 |

**Nearly the whole system either produces `review_log` rows or reads them.** The engine is therefore a log with a scheduler on one side and a set of views on the other.

---

## 5. Two layers, kept apart

A common confusion, worth stating up front. The engine has two decision layers that answer different questions:

| Layer                 | Question                                                                                              | Mechanism                                         | Pure? |
| --------------------- | ----------------------------------------------------------------------------------------------------- | ------------------------------------------------- | ----- |
| **Scheduling (FSRS)** | "How should this _item's_ memory trajectory change, and when is it naturally due?"                    | difficulty / stability / retrievability; `next()` | yes   |
| **Priority (queue)**  | "Out of everything eligible _today_, what should this student see, in what order, within their time?" | weighted features, budget, mix, interleave        | yes   |

A _Sure + wrong_ answer gives FSRS exactly the grade _Again_ that a _No idea + wrong_ would. What differs is the **priority layer**: the misconception flag forces the item into tomorrow's candidate pool and boosts its rank. The scheduler never learns the word "misconception".

---

## 6. The life of an item

```mermaid
stateDiagram-v2
  [*] --> Unseen: item generated from a chunk
  Unseen --> Active: first review
  Active --> Active: review with any grade
  Active --> Flagged: Sure and wrong
  Flagged --> Active: next review that is not Sure and wrong
  Flagged --> Flagged: Sure and wrong again
  Unseen --> Retired: source chunk removed or changed
  Active --> Retired: source chunk removed or changed
  Flagged --> Retired: source chunk removed or changed
  Retired --> [*]
```

- **Unseen** = no `card_state` row. Eligible for the _new_ pool.
- **Active** = has a `card_state` row; due when `due_at` passes.
- **Flagged** = `misconception_until` is set; due no later than the start of the next local day.
- **Retired** = `items.retired_at` set. History stays for evaluation; the item leaves every queue and forecast.

---

## 7. A day, concretely

_(Illustrative figures; the arithmetic is the real arithmetic from the linked sections.)_ Asha (18) has a 15-minute budget, two weeks of history, and a physics exam in 5 days.

1. **Morning — session build.** The engine finds 14 items with memory state that are eligible (12 due, 2 open misconceptions from yesterday) and 40 unseen items. Slot count `N = floor(900 s / 30 s) = 30`. With 14 old items against 30 slots, new items may fill the free space but only up to 25 % of `N`: 8. The plan has **22 items** (≈ 11 minutes), topics interleaved, each entry holding the features that placed it. (Worked in [06](06-queue-ranker.md) §9.4.)
2. **Item 7 — a mechanics question.** She sees the stem and options, taps **Sure**, then picks option B. The correct option is C, so the answer endpoint records it as wrong.
3. **The write path.** `correct = false`, confidence _Sure_ ⇒ grade **Again**, `misconception = true`. The scheduler (this was a mature item, `S = 100`) says next interval **4 days**; the override sets `misconception_until` = tomorrow 00:00 local. `review_log` row and `card_state` row are committed together. (Numbers: [04](04-scheduler.md) §6.4.)
4. **The reveal.** _"You were sure about B. Your notes (page 34) say C."_ with a citation. The explanation drawer is Anurag's; the data came back in the same response.
5. **Tomorrow.** The item is in the misconception reserve, ranked first among the old pool by the `w3 = 5` boost, interleaved with other topics.
6. **Evening, on the dashboard.** The calibration curve shows her "Sure" answers right 81 % of the time against a nominal 90 % — mildly over-confident. The exam panel says: _"Tight: you need ~12 reviews a day; plan for 14 to allow for mistakes."_ (Panel contracts: [08](08-analytics.md), [07](07-exam-mode.md) §7.)

None of this required the engine to know what physics is. It knows items, grades, and time.

---

## 8. What gets built when

The engine follows the seven phases in `build-plan.md` §8; Vaibhav's task lists are in `task-distribution.md` §5. Engine-specific sub-steps and test gates are in [10](10-implementation-plan.md). Summary:

| Phase | Engine deliverable                                                                                                   | Why this order                          |
| ----- | -------------------------------------------------------------------------------------------------------------------- | --------------------------------------- |
| 0     | `Scheduler` interface and types; `docker-compose`, `packages/db`                                                     | contract first                          |
| 1     | `recordReview()` with a placeholder scheduler; review API; bare review screen; **logging of confidence and latency** | P1: capture before intelligence         |
| 2     | FSRS + SM-2 behind the interface; replace the placeholder; rebuild tool                                              | the scheduler needs real material       |
| 3     | latency-relative grading, misconception override, queue ranker, exam mode, review/exam screens, synthetic students   | the engine proper; cohort starts        |
| 4     | analytics endpoints, calibration panel                                                                               | reads what Phase 3 wrote                |
| 5     | duels call `recordReview({ context: 'duel' })`                                                                       | free once the write path exists         |
| 6     | evaluation harness and numbers                                                                                       | needs calendar time to have accumulated |

The exit criteria are the ones in `build-plan.md` §8; [10](10-implementation-plan.md) §4 maps each to the test that proves it.
