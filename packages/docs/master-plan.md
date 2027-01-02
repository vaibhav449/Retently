# Retently master plan

> **Version:** 2.1 · **Date:** 2026-12-07 (v2: 2026-12-03) · **Team:** Anurag Deshmukh · Vaibhav Chaubey
> **What 2.1 adds:** §2.1 (how the engine decides: formulas, no model training), the deterministic tagger, ideas from the research report, the research and publication track (§8.1) and the Visautact note (§8.2).
> **Status:** the plan we follow from now on. It replaces the order of work in [status.md](status.md) §3–§4 and the phases after Phase 3 in [build-plan.md](build-plan.md) and [task-distribution.md](task-distribution.md). Those documents still hold the technical detail (the stack, the engine spec, the contracts); where they disagree with this plan on _what comes next_ or _who builds it_, this plan wins.
> **Sign-off:** [ ] Anurag · [ ] Vaibhav. Per the working rules, it binds both of us once both boxes are ticked.
> **Dates superseded (2026-12-29):** the milestones in §6, the status in §3 and the due dates in §5 are replaced by [development-plan.md](development-plan.md), built around the faculty's January–May 2027 semester. Everything else here still holds.

---

## 1. Why the plan changed

We started with a semester project: a study workspace with a revision engine at its centre. We are now building a company. What we have learned:

- **The product is the student's knowledge graph,** not any single screen. It records which concepts each student understands, how fast they forget, how well they judge their own knowledge, and what they believe that is wrong.
- **Every feature is a product on top of that graph,** and every product writes back to it. Revision questions, a teaching engine and peer matching all read the graph to decide what to do, and what the student does there updates it. That loop is the moat: the more a student uses Retently, the better it knows them, and the harder it is to replace.
- **Some planned work doesn't feed the graph** (ghost text, live cursors, the browser extension). It moves to the back. Work that does feed it (concepts, embeddings, richer question types, real users) moves to the front.

## 2. The system we are building

```mermaid
flowchart TB
  subgraph C["1 · Content layer (Anurag)"]
    SYL["Syllabus: concepts + prerequisite edges"]
    NOTES["Notes and PDFs → chunks → embeddings"]
    ITEMS["Items: MCQ, cloze, short answer"]
    NOTES --> ITEMS
    SYL -- "item_concepts (tagger)" --> ITEMS
  end
  subgraph E["2 · Event log (Vaibhav)"]
    RL["review_log: answers"]
    LE["learning_events: taught, explained, placement, duel, peer session"]
  end
  subgraph G["3 · Student graph (Vaibhav)"]
    CS["card_state: memory per item (FSRS)"]
    MS["concept_state: mastery, forgetting rate, calibration, misconceptions per concept"]
  end
  subgraph P["4 · Products"]
    REV["Daily review + exam mode (Vaibhav)"]
    TEACH["Teaching engine (Anurag)"]
    MAP["Student map + analytics (Anurag UI, Vaibhav data)"]
    PEER["Matching + duels (Vaibhav)"]
  end
  ITEMS --> REV
  C --> TEACH
  E -->|"replay (pure, versioned)"| G
  G --> REV & TEACH & MAP & PEER
  REV & TEACH & PEER -->|"write events, never state"| E
```

### The rules that keep the graph trustworthy

| #   | Rule                                                                                                                                                                        | Why                                                                                            |
| --- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| G1  | **Products write events, never graph state.** Only the projection writes `card_state` and `concept_state`.                                                                  | Products can't corrupt each other's view, and the model can be changed without migrating data. |
| G2  | **The graph is a projection of the log.** `concept_state` = a pure, versioned fold over `review_log` + `learning_events`, rebuilt by replay, like `card_state` today.       | When we improve the model, we replay history through version 2.                                |
| G3  | **Teaching never raises mastery.** A `taught` event is only recorded. Mastery moves only on evidence from a later answer.                                                   | Otherwise the graph inflates itself and every product makes worse decisions.                   |
| G4  | **Every event carries provenance:** which product, which model or prompt version, which item version.                                                                       | We can find and discount bad evidence later.                                                   |
| G5  | **Concepts are shared; memory is personal.** Concepts and items belong to content; a student's state is theirs.                                                             | Students become comparable without sharing anyone's data.                                      |
| G6  | **The graph's health is measured:** how well it predicts a student's next answer (log loss on held-out reviews, against a baseline).                                        | "Data moat" is only true if the data predicts. This is the graph's north-star metric.          |
| G7  | **Adults first.** 18+ only until we have verifiable parental consent; no behavioural tracking beyond what serves the student; matching on mastery only with opt-in consent. | DPDP Act (mvp-spec §13). Children's data rules apply to us exactly as to a large company.      |

### 2.1 How the engine decides: formulas, not model training

**We train no models.** Every number in the student graph is a transparent formula over the event log; LLMs are helpers whose output is constrained and cached. The research ([report](research/reports/Knowledge%20graph%20student%20modelling%20papers.md)) backs this: at our scale, simple count-based formulas match or beat deep models, and FSRS-6 is the best interpretable memory model.

| Job                                  | How                                                                                                                                         | Owner   |
| ------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------- | ------- |
| Memory per question                  | FSRS-6 (already built)                                                                                                                      | Vaibhav |
| Memory per concept                   | Average of the concept's question memories                                                                                                  | Vaibhav |
| Mastery per concept                  | Knowledge tracing (BKT) where how much an answer counts depends on confidence: "Sure + right" counts most, "No idea + right" almost nothing | Vaibhav |
| Question difficulty, student ability | Elo ratings (as in chess)                                                                                                                   | Vaibhav |
| Misconceptions                       | Confidence-weighted count per wrong option; confirmed when seen on two different questions; re-test within days                             | Vaibhav |
| Calibration                          | Share of "Sure" answers that were right, per student and per concept                                                                        | Vaibhav |
| What to learn next                   | "Ready to learn": not mastered, all prerequisites mastered and remembered (forward); weak-prerequisite check after a failure (backward)     | Vaibhav |
| Concept extraction from notes        | Deterministic cascade (see M1); the LLM only picks from the curriculum's list; results cached as events                                     | Anurag  |
| Question writing, teaching, hints    | LLM agents                                                                                                                                  | Anurag  |

All thresholds and weights are versioned parameters, tuned later by replaying the log, never edited silently.

## 3. Where we are (2026-12-03)

**Built and on `master`:** accounts (18+), notes with autosave, question generation through the worker, the realtime `/events` socket, FSRS and SM-2 with replay, `recordReview()` with confidence, latency and misconceptions, the daily queue, exam mode with forecasts, synthetic students and `db:seed`. CI is green.

**In progress, not merged:**

- The UI redesign on `feat/demo-ui-polish` (Anurag): section colours, React Bits components, the design spec in [ui-design.md](ui-design.md). It still needs a check in a freshly restarted dev server, including a report that buttons don't respond to clicks.

**Known issues:** the flaky QA7 timing check (Vaibhav); `startOfLocalDay` in `packages/llm` is wrong in zones that skip midnight (Anurag); nothing is deployed, so no staging and no real users yet.

## 4. What changes from the old plan

| Old plan item                                     | Now                                                                                          | Why                                                                         |
| ------------------------------------------------- | -------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------- |
| Topic tagging (`items.topic_id`)                  | **Promoted and reshaped:** shared concepts, prerequisite edges, many-to-many `item_concepts` | The nodes of the graph. A single topic id can't be compared across students |
| Embeddings (Phase 2, after collaboration)         | **Promoted** to M1                                                                           | Concept mapping, RAG and matching all need them                             |
| Cloze, short answer, `gradeShortAnswer()`         | **Kept,** M1                                                                                 | Better evidence per answer than MCQ alone                                   |
| Staging deploy + classmate cohort                 | **Promoted to the top**                                                                      | No real users means no real graph. Calendar time can't be bought later      |
| Analytics endpoints + dashboard                   | **Reframed** as the student map: mastery by concept, not by note                             | The graph's own screen                                                      |
| RAG chat + misconception explanation              | **Reframed** as teaching engine v1                                                           | A product that reads the graph and writes `taught` events                   |
| Evaluation harness                                | **Extended** with the graph-health metric (G6)                                               | Proves the moat                                                             |
| Duels                                             | **Kept,** later (M4); answers already flow into the log                                      | A product that feeds the graph                                              |
| Peer matching proposal                            | **Kept,** M4, with mastery as an opt-in signal                                               | Matching becomes a graph product                                            |
| PDF upload                                        | **Kept,** M2                                                                                 | More content, more concepts                                                 |
| Sharing + `document.changed`                      | **Kept, minimal** (owner + read access, the change event)                                    | Vaibhav's ingest pipeline depends on the event                              |
| Live cursors, presence, Hocuspocus co-editing     | **Deferred** to after M5                                                                     | Doesn't feed the graph                                                      |
| Ghost text                                        | **Deferred** to after M5                                                                     | Doesn't feed the graph; the most expensive LLM feature                      |
| Browser extension                                 | **Deferred** (unchanged: stretch)                                                            | —                                                                           |
| Non-goal "no cross-student priors" (engine 01 §2) | **Reversed** by decision record D-G1                                                         | Item difficulty, cold start and prerequisite discovery need population data |

## 5. Decisions to make now

Each needs both of us; record each one in `revision-engine/11-decisions.md` (D-G…) or in this document.

| #    | Decision                                                                                                                    | Recommendation                                                                        | Owner to draft | Due        |
| ---- | --------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------- | -------------- | ---------- |
| D-G1 | Reverse the "no cross-student data" non-goal, within G7                                                                     | Yes: pooled, pseudonymous statistics (item difficulty, concept priors) only           | Vaibhav        | 2026-12-10 |
| D-G2 | The first vertical (whose syllabus becomes the concept list)                                                                | **Decided 2026-12-03: GATE CS**, loaded as data, never hard-coded (§5.1)              | Anurag         | Done       |
| D-G3 | Concept schema: `curricula`, `concepts`, `concept_edges`, `curriculum_concepts`, `item_concepts` (weighted), tagger version | As in §5.1; replaces `items.topic_id` and the exams' `src:` topic keys over time      | Anurag         | 2026-12-13 |
| D-G4 | `learning_events` contract: event types, provenance fields                                                                  | A new append-only table next to `review_log`, same write-path rules                   | Vaibhav        | 2026-12-13 |
| D-G5 | The embedding model (locks the vector size)                                                                                 | `gemini-embedding-001` at 768 dimensions (peer-matching plan §3.5)                    | Anurag         | 2026-12-13 |
| D-G6 | The first mastery model                                                                                                     | Start simple and interpretable (BKT or Elo per concept), compare by G6, upgrade later | Vaibhav        | M2 start   |
| D-G7 | Home state for the company, and incorporation                                                                               | The state we actually work from (see the schemes doc)                                 | Both           | 2026-12-20 |

### 5.1 Curricula are data, not code

GATE CS is the **first curriculum, not a setting.** Adding a second one (JEE, NEET, CAT, a university course) must be a data change, never a code change.

| Rule                                                                                                                                                                                                                                                              | What it means in practice                                                                                                             |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| **C1 · Concepts are global; a curriculum is a view over them.** `concepts` and `concept_edges` are one shared graph. `curricula` lists the exams we support; `curriculum_concepts` says which concepts each one covers, with its own sections, order and weights. | "Recursion" is one concept, used by GATE CS and later by a university data-structures course. A student's mastery of it carries over. |
| **C2 · A curriculum arrives as a versioned file.** `packages/curricula/<key>/<version>.json` (concepts, edges, sections, weights), validated by a Zod schema in `packages/contracts` and loaded by `npm run curriculum:import -- <key>`.                          | Adding JEE = writing `packages/curricula/jee-main/2027.json` and running the import. Updating GATE's syllabus = a new version file.   |
| **C3 · No curriculum name in application code.** No `if (curriculum === "gate-cs")`, no "GATE" in components. Names, labels and colours come from the `curricula` row. A lint rule or grep check in CI guards this.                                               | Screens show whatever curricula exist.                                                                                                |
| **C4 · Students choose, products follow.** A student picks one or more curricula (`user_curricula`) at onboarding and can change it. The tagger, ranker, exams, student map and matching read the student's active curricula.                                     | A student preparing for two exams sees both maps from the same concept graph.                                                         |
| **C5 · The tagger and the LLM prompts take the curriculum as input.** The concept list a chunk is matched against, and any exam-specific wording, come from the curriculum's data.                                                                                | One tagger for every curriculum.                                                                                                      |
| **C6 · Exams point at a curriculum.** An exam's scope is a curriculum plus a subset of its sections or concepts (and, as now, notes).                                                                                                                             | "GATE CS 2027, all sections" or "only Algorithms and OS".                                                                             |

## 6. Milestones

Dates are targets; we move them in the weekly sync, not silently. Each milestone ends with a demo on staging.

```mermaid
gantt
  dateFormat YYYY-MM-DD
  axisFormat %d %b
  section Milestones
  M0 Clear the decks             :m0, 2026-12-03, 2026-12-13
  M1 Concept layer + staging     :m1, 2026-12-14, 2027-01-10
  M2 Student graph v1            :m2, 2027-01-11, 2027-02-07
  M3 Teaching engine v1          :m3, 2027-02-08, 2027-03-07
  M4 Graph products: match, duel :m4, 2027-03-08, 2027-04-04
  M5 Public beta                 :m5, 2027-04-05, 2027-04-30
  section Startup track
  Incorporate, DPIIT, incubator  :s1, 2026-12-10, 2027-01-31
  Grants (SISFS + state)         :s2, 2027-02-01, 2027-04-30
  section Cohort
  Cohort live on staging         :c1, 2027-01-05, 2027-04-30
```

### M0 · Clear the decks (to 2026-12-13)

**Exit:** `master` is clean, staging serves the app, the decisions in §5 marked for this date are recorded.

| Anurag                                                                                         | Vaibhav                                                                        |
| ---------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------ |
| - [ ] Verify the UI redesign in a fresh dev server, fix the click issue, open the PR and merge | - [ ] Stop the QA7 flake failing CI, then speed up the session build           |
| - [ ] Fix `startOfLocalDay` in `packages/llm` (reuse `packages/revision/time.ts`)              | - [ ] VM up with `deploy/setup-vm.sh`, `VM_HOST` and secrets set; staging live |
| - [ ] Draft D-G3 (concept and curriculum schema, §5.1) and D-G5 (embedding model)              | - [ ] Draft D-G1 (cross-student data), D-G4 (`learning_events`)                |
| - [ ] Retire the old `notes-ui` worktree and branch                                            | - [ ] Run the Phase 0 and 1 exit checks on staging                             |

**Together:** CODEOWNERS (mirroring §7), the 30-minute concept-schema session, sign this plan.

### M1 · Concept layer + real users (2026-12-14 → 2027-01-10)

**Exit:** every new item is tagged to concepts; cloze and short-answer items are reviewable; the classmate cohort uses staging daily.

| Anurag                                                                                                                                                                                                                               | Vaibhav                                                                                                                   |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------- |
| - [ ] Migration + contracts: `curricula`, `concepts`, `concept_edges`, `curriculum_concepts`, `user_curricula`, `item_concepts`, tagger version (both approve)                                                                       | - [ ] `learning_events` table, contract and the one write function, beside `recordReview()`                               |
| - [ ] Curriculum file format (Zod), `packages/curricula/`, `npm run curriculum:import`, the C3 check in CI                                                                                                                           | - [ ] Analytics endpoints with fixtures first: mastery, calibration, misconceptions, workload                             |
| - [ ] First curriculum file: GATE CS (concepts, aliases, one-line definitions, prerequisite edges, sections; weights from past GATE papers (PYQs)). LLM drafts edges, a person checks them                                           | - [ ] Ranker and exams read the student's active curricula (C4, C6)                                                       |
| - [ ] Curriculum picker in onboarding and settings                                                                                                                                                                                   |                                                                                                                           |
| - [ ] Embeddings in pgvector for chunks and concepts                                                                                                                                                                                 | - [ ] Review screens and grading path for cloze and short answer                                                          |
| - [ ] Concept tagger in `packages/ingest`, a deterministic cascade: exact or alias match → fuzzy match → BM25 → embedding similarity with a threshold → LLM choosing only from the list (3 votes, cached as an event) → human review | - [ ] `ingest.requested` on `document.changed`; item reconciliation                                                       |
| - [ ] Cloze and short-answer generation; `gradeShortAnswer()`                                                                                                                                                                        | - [ ] Exams scope by concept as well as by note                                                                           |
| - [ ] Minimal sharing (read access) and `document.changed` on save                                                                                                                                                                   | - [ ] Cohort operations on staging: invites, monitoring, the consent text                                                 |
|                                                                                                                                                                                                                                      | - [ ] The ranker logs the probability of each choice and adds a little randomness (needed to evaluate it later from logs) |

**Together:** recruit the cohort (target 20–30 adult GATE CS students).

### M2 · Student graph v1 (2027-01-11 → 2027-02-07)

**Exit:** each student has a `concept_state` per concept, rebuilt by replay; the graph-health metric is reported weekly; students can see their map.

| Anurag                                                                                           | Vaibhav                                                                                                        |
| ------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------- |
| - [ ] Student map UI: concepts by mastery, prerequisites, misconceptions (on Vaibhav's fixtures) | - [ ] Mastery projection: pure, versioned fold → `concept_state`; `engine:rebuild` and `engine:check` cover it |
| - [ ] Concept pages: what a concept is, its items, the student's evidence                        | - [ ] Item statistics across students (difficulty, discrimination) under D-G1; flag bad items                  |
| - [ ] PDF upload → per-page chunks → tagging                                                     | - [ ] Placement test: adaptive item selection for a new student's empty graph                                  |
| - [ ] Photos of handwritten notes → Gemini vision → markdown note → same pipeline                | - [ ] Confidence-weighted mastery (§2.1) and the misconception count, with their starting constants versioned  |
| - [ ] Item quality set (about 30 hand-checked chunks) and tagger accuracy check                  | - [ ] Evaluation harness: G6 metric (next-answer log loss vs baseline), weekly report                          |
|                                                                                                  | - [ ] Concept-aware ranker features (weak prerequisites, exploration probes for stale concepts)                |

### M3 · Teaching engine v1 (2027-02-08 → 2027-03-07)

**Exit:** "learn this today" recommendations from the graph; a teach flow for a concept and for a misconception; `taught` events recorded; a holdout group to measure effect.

| Anurag                                                                                                         | Vaibhav                                                                                       |
| -------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| - [ ] RAG core: retrieval over chunks, pedagogy prompt, citations, refusal below threshold, eval set           | - [ ] "Frontier" API: concepts whose prerequisites are mastered but which aren't, per student |
| - [ ] Teach flow UI: explain → check with a question → hand back to review                                     | - [ ] `taught` / `explained` events through `learning_events` (G3)                            |
| - [ ] Misconception explanation flow ("you were sure of X; your notes say Y")                                  | - [ ] Holdout assignment and the effect report (teaching vs spacing alone)                    |
| - [ ] Hint ladder in review: small hint → point to the note → full explanation (hint level logged as evidence) | - [ ] Backward gap check: after a failure, find the weak prerequisite                         |
| - [ ] Today page: "learn next" and "weak spots" from the frontier API                                          | - [ ] LLM cost per student per day in the weekly report (with Anurag's `llm_usage`)           |

### M4 · Graph products: matching and duels (2027-03-08 → 2027-04-04)

**Exit:** opt-in peer matching that can use mastery; friend-code duels (built early; since D-67 their answers stay out of the graph).

| Anurag                                                                          | Vaibhav                                                                                                                                     |
| ------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| - [ ] Consent and privacy settings UI (discoverable, use my learning data)      | - [ ] Peer matching per [features/peer-matching](features/peer-matching/implementation.md), with complementary mastery as an opt-in feature |
| - [ ] Profile and match screens in the app shell                                | - [ ] Block, report and rate limits before any match is shown                                                                               |
| - [ ] Embedding and moderation hooks the matching worker needs (`packages/llm`) | - [ ] Duels: [built ahead of plan](features/quiz-duel/IMPLEMENTATION_PLAN.md), without `recordReview()` (D-67); to do: matching by meaning  |

### M5 · Public beta (2027-04-05 → 2027-04-30)

**Exit:** open sign-up for adults in the vertical; the numbers in §9 reported; grant applications in.

| Anurag                                                      | Vaibhav                                                     |
| ----------------------------------------------------------- | ----------------------------------------------------------- |
| - [ ] Security pass on web and APIs; DPDP review            | - [ ] Load checks (queue, realtime, duels); backups, alerts |
| - [ ] Landing page and onboarding                           | - [ ] One command that regenerates every number in §9       |
| - [ ] Cost tuning: model choices, caching, per-user budgets | - [ ] Scheduler and mastery model v2 if G6 says so          |

### After M5 (parked, in priority order)

Live co-editing (Hocuspocus, cursors, presence) · ghost text · a second vertical · the browser extension · schools and under-18s (only with verifiable parental consent).

## 7. Who owns what

The split from task-distribution §1 still holds, extended to the graph: **Anurag owns what the graph is made of and what students see; Vaibhav owns how the graph learns and the products that rank, schedule and match.**

| Area                                                                               | Owner                    |
| ---------------------------------------------------------------------------------- | ------------------------ |
| Concepts, prerequisite edges, the tagger, embeddings, item generation and grading  | Anurag                   |
| `packages/ingest`, `packages/llm`, RAG and the teaching engine                     | Anurag                   |
| `apps/web` shell, notes, student map, concept pages, teach flow, settings, landing | Anurag                   |
| `review_log`, `learning_events`, `recordReview()`, the projections and replay      | Vaibhav                  |
| `packages/scheduler`, `packages/revision`, analytics queries, frontier API         | Vaibhav                  |
| Review, placement and exam screens; duels and matching                             | Vaibhav                  |
| `apps/worker`, `apps/realtime` (`/events`, duels), `eval/`, staging and deploy     | Vaibhav                  |
| `packages/db`, `packages/contracts`, CI, this plan                                 | **Both** (two approvals) |

**Seams** (whoever builds it ships the Zod shape and a fixture first):

| Shared piece                        | Built by | Used by                                 |
| ----------------------------------- | -------- | --------------------------------------- |
| Concept tables + `item_concepts`    | Anurag   | Vaibhav: projection, ranker, exams      |
| `learning_events` write function    | Vaibhav  | Anurag: teach flow, placement UI events |
| `concept_state` read API + fixtures | Vaibhav  | Anurag: student map, Today page         |
| Frontier API                        | Vaibhav  | Anurag: teaching engine, Today page     |
| `gradeShortAnswer()`                | Anurag   | Vaibhav: review pipeline                |
| `<Citation>`                        | Anurag   | Vaibhav: review reveal                  |

The working rules don't change: nobody takes an item off the other's list without asking, and a lighter week pulls your own next item forward.

## 8. Startup track (parallel)

Details and links: the "Government Schemes for EdTech Startups in India" doc.

| Step                                                                          | Lead    | Target     |
| ----------------------------------------------------------------------------- | ------- | ---------- |
| Decide the home state (D-G7); incorporate a private limited company           | Anurag  | 2026-12-31 |
| DPIIT recognition, state startup registration, Udyam                          | Anurag  | 2027-01-31 |
| Pitch, demo video and cohort numbers (reused for every application)           | Both    | 2027-01-31 |
| Apply to one or two incubators that run SISFS and MeitY TIDE 2.0 / GENESIS    | Anurag  | 2027-02-15 |
| SISFS (up to ₹20 lakh grant) and the state grant                              | Anurag  | 2027-03-31 |
| Government pilot calls (Maharashtra Startup Week, Karnataka Government First) | Vaibhav | When open  |

The lead drafts and files; the other reviews. Founders' equity and roles are agreed in writing before incorporation.

### 8.1 Research and publication track

Our faculty advisor asked us to build our own engine and publish. The research report found an open gap: **no published model uses confidence asked before the answer options appear, together with spaced repetition and a concept graph, on real students**, and no public dataset has that data. Retently collects all of it.

| Step                                                                                                                                                                 | Owner   | Target                                                  |
| -------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------- | ------------------------------------------------------- |
| Read the core papers (the 14-paper list in the research report) with the advisor                                                                                     | Both    | December 2026                                           |
| Systematic literature search to confirm the gap before claiming it                                                                                                   | Anurag  | 2026-12-31                                              |
| Ethics approval and consent text for the cohort (college ethics committee)                                                                                           | Vaibhav | Before the cohort                                       |
| Paper 1: "Does confidence asked before the answer improve recall prediction?" Compare our formulas with and without confidence on cohort data, plus public baselines | Both    | Short paper or poster, EDM or AIED 2027; arXiv preprint |
| Paper 2: dataset paper releasing anonymised Retently data (confidence, wrong option, latency, concepts)                                                              | Both    | LAK28 (about September 2027)                            |
| Paper 3: "Sure + wrong" early re-test trial, randomised within students                                                                                              | Both    | EDM or AIED 2028                                        |

2027 deadlines (ITS 15 January; AIED about 1 February; EDM about 15 February) must be checked on the official sites. Paper 1 needs a few weeks of cohort data, so a 2027 submission is only realistic as a short paper or poster.

### 8.2 Possible partner: Visautact (Anurag's internship company)

Their patent (US 10,290,222 B2: interactive tutorials with escalating prompts, virtual characters and sensors) does not cover Retently, and Retently does not use it. It is a possible **partnership**: our engine (per-skill mastery, prerequisites, spaced re-practice) could decide how much help their tutorials give and when to practise again. **Before any pitch:** Anurag checks the IP clauses of his internship agreement, Vaibhav agrees, and any pilot is under a written agreement on ownership. Not before M1.

## 9. How we measure progress

| Metric                                                                           | Owner   | First reported |
| -------------------------------------------------------------------------------- | ------- | -------------- |
| Graph health (G6): next-answer log loss vs baseline, per model version           | Vaibhav | M2             |
| Weekly active students; day-7 and day-30 retention                               | Vaibhav | M1             |
| Misconception recovery: share answered right, with Sure, at the next two reviews | Vaibhav | M1             |
| Calibration over time (Brier score)                                              | Vaibhav | M1             |
| Tagger accuracy on the hand-checked set                                          | Anurag  | M2             |
| Teaching effect vs holdout                                                       | Vaibhav | M3             |
| LLM cost per active student per day                                              | Anurag  | M1             |

## 10. Risks

| Risk                                                     | Mitigation                                                              |
| -------------------------------------------------------- | ----------------------------------------------------------------------- |
| No real users, so no real graph                          | Staging and the cohort come first (M0–M1); synthetic students meanwhile |
| Bad items poison mastery                                 | Item statistics (M2), the quality set, provenance on every event (G4)   |
| The loop only tests weak spots, so strong spots go stale | Exploration probes in the ranker (M2)                                   |
| Teaching looks effective when spacing did the work       | Holdout group from the start of M3                                      |
| DPDP exposure                                            | Adults only, consent for matching, data minimisation (G7); review in M5 |
| Scope creep from the deferred list                       | Anything not in §6 waits until after M5 unless both agree               |
| Startup tasks crowd out building                         | One lead per step; a fixed weekly slot for the startup track            |

## 11. Weekly rhythm

A 15-minute sync each week: last week against this plan, the next week, blockers, and any date that moves. Changes to this plan are made in a PR both of us approve.
