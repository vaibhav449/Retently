# Retently development plan: the study semester

> **Version:** 1.0 · **Date:** 2026-12-29 · **Team:** Anurag Deshmukh · Vaibhav Chaubey
> **Replaces:** the dates and milestones in [master-plan.md](master-plan.md) §3, §5 (due dates) and §6. The rest of the master plan still holds: the graph rules G1–G7, the curriculum rules C1–C6, the formulas in §2.1, the ownership table in §7, and the startup and research tracks in §8.
> **Sign-off:** [ ] Anurag · [ ] Vaibhav
> **First:** the demo sprint for the 2 January presentation ([demo-sprint.md](demo-sprint.md)), 29 Dec → 1 Jan. P0 below therefore runs 3–8 January; S-day does not move.

---

## 1. What changed

1. **The first users are our faculty advisor's students.** The courses he teaches in the next semester (January to May 2027) become Retently's first curricula. His students use the app for the whole semester, and their data feeds the three papers (§7).
2. **The study comes first.** Every other planned feature stays in the plan, but it is scheduled after the work the study needs and never in front of it.
3. **The course graph is on hold until we get the course material.** We build every tool the graph needs now and test it on a sample curriculum. When the material arrives, we run a fixed two-week graph sprint (§5).
4. **GATE CS is no longer the first curriculum.** Because curricula are data (C1–C6), GATE CS stays possible later as a second file, with no code change.
5. **M0 slipped.** Nothing has been merged since 1 December (`master` is at `53a0101`, with no open PRs). M0's tasks move into Phase 0 below.

## 2. Where we are (2026-12-29)

**Built and on `master`:**

- accounts (18+ only)
- notes with autosave
- MCQ generation through the worker
- the `/events` socket
- FSRS-6 and SM-2 with replay
- `recordReview()` with confidence, latency and misconception retests
- the daily queue
- exam mode with forecasts
- synthetic students and `db:seed`

CI is green.

**What `review_log` already records for the papers:**

- confidence, asked before the options appear
- correctness
- the response, including the option chosen
- latency
- elapsed days
- context
- scheduler version

**What it still lacks:**

- item and prompt version (G4)
- client version
- the ranker's choice probability (propensity)
- the experiment arm
- a link to a study consent

**Not merged:**

- **The UI redesign** on `feat/demo-ui-polish`, uncommitted. The "buttons don't respond" report is still open.
- **Four docs that exist only on Anurag's machine:** [master-plan.md](master-plan.md), [ui-design.md](ui-design.md), `research/` and this plan. Vaibhav has not seen them.

**Known issues:**

- The QA7 timing flake.
- `startOfLocalDay` in `packages/llm/src/day.ts` is wrong in zones that skip midnight.
- Nothing is deployed. There is no staging server and there are no real users.

## 3. The calendar

```mermaid
gantt
  dateFormat YYYY-MM-DD
  axisFormat %d %b
  section Build
  P0 Unblock                         :p0, 2026-12-29, 2027-01-05
  P1 Study-ready                     :p1, 2027-01-06, 2027-01-17
  P2 Graph engine                    :p2, 2027-01-18, 2027-02-14
  P3 Graph for students + experiment :p3, 2027-02-15, 2027-03-14
  P4 Product features                :p4, 2027-03-15, 2027-04-25
  P5 End of semester + papers        :p5, 2027-04-26, 2027-06-30
  section Study
  Students on staging                :s1, 2027-01-18, 2027-05-31
  Sure+wrong experiment (Paper 3)    :s2, 2027-02-15, 2027-05-15
  section Waiting
  Course graph sprint (on arrival)   :crit, g1, 2027-01-18, 14d
```

**S-day = Monday 18 January 2027:** the day the app must be ready for students. If classes start earlier, students join from S-day. If the faculty gives a different date, move P1's end to match and keep everything after it relative.

The graph sprint bar is a placeholder. It starts on the day the course material arrives, wherever that falls.

**Why this order:**

- **Paper 1 needs no graph.** It compares item-level predictions with and without confidence, and the app already collects that. So students can start with their own notes from S-day, and the clock for spaced-repetition data starts then.
- **Data collected before the graph arrives is not lost.** `concept_state` is a replay of the log (G2), so once the course graph is imported and old items are tagged, every past answer counts towards concept mastery.
- **Paper 3's randomisation must start early enough** to leave weeks for a delayed retention test before end-semester exams. That is why it starts on 15 February.

## 4. Phases, split between Anurag and Vaibhav

The split follows master-plan §7: **Anurag owns what the graph is made of and what students see; Vaibhav owns how the graph learns, the event log, staging and the experiment.** Every seam between the two lanes ships its Zod shape and a fixture first, so neither of us waits for the other.

### P0 · Unblock (29 Dec → 5 Jan)

**Exit:**

- `master` holds the UI redesign and all the planning docs.
- Staging serves the app.
- The ethics application is submitted.
- D-G1, D-G3, D-G4 and D-G5 are recorded.

| Anurag                                                                                                           | Vaibhav                                                                                                  |
| ---------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| - [ ] Docs PR: `master-plan.md`, `development-plan.md`, `ui-design.md`, `research/` (so Vaibhav can review them) | - [ ] VM up with `deploy/setup-vm.sh`; `VM_HOST` and secrets set; staging live over HTTPS                |
| - [ ] UI redesign: test in a freshly restarted dev server, fix the click issue, PR, merge                        | - [ ] Run the Phase 0 and 1 exit checks on staging                                                       |
| - [ ] Fix `startOfLocalDay` (reuse `packages/revision/time.ts`)                                                  | - [ ] Stop QA7 failing CI at random                                                                      |
| - [ ] Draft D-G3 (concept and curriculum schema) and D-G5 (embedding model)                                      | - [ ] Draft D-G1 (cross-student data) and D-G4 (`learning_events`)                                       |
| - [ ] Finish the systematic literature search that confirms the research gap (was due 31 Dec)                    | - [ ] Draft the ethics application: consent, 18+ check, withdrawal, de-identification, data release plan |

**Together:**

- Sign this plan.
- The 30-minute schema session.
- Submit the ethics application with the faculty.
- Meet the faculty with the questions in §6.

### P1 · Study-ready (6 Jan → 17 Jan)

**Exit:**

- A student can sign up on staging, give study consent (or decline), write or receive notes, and review daily.
- Every answer is logged with schema v1.
- Backups run.
- A minimum security check has been done.

| Anurag                                                                                                                                                                  | Vaibhav                                                                                                                                |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| - [ ] Migration and contracts for `curricula`, `concepts`, `concept_edges`, `curriculum_concepts`, `user_curricula` and `item_concepts` (both approve)                  | - [ ] **Research logging schema v1:** item and prompt version, client version, experiment arm, consent link; freeze it and document it |
| - [ ] Curriculum file format (Zod), `packages/curricula/`, `npm run curriculum:import` and the C3 check in CI                                                           | - [ ] `learning_events` table, contract and its one write function, next to `recordReview()`                                           |
| - [ ] **Sample curriculum** (about 20 concepts with edges, for example a data-structures slice) as the fixture Vaibhav builds against while the course graph is on hold | - [ ] Ranker: a seeded ε-exploration, with the probability of each choice logged                                                       |
| - [ ] Study consent screens: an information page, consent separate from the account, and "withdraw" and "delete my data" in settings                                    | - [ ] Study backend: consent records; withdrawal excludes or deletes the student's data; `npm run research:export` with hashed IDs     |
| - [ ] Course picker at onboarding (C4)                                                                                                                                  | - [ ] Staging operations: invites, monitoring, nightly database backups with one restore tested                                        |
| - [ ] Minimal sharing (read access) so course material can be given to enrolled students; `document.changed` on save                                                    | - [ ] Minimum security check: secrets, TLS, rate limits, and `canAccessSource()` on every route (Anurag reviews the web side)          |

**Together:**

- The student team (not the faculty) briefs the class and collects consent.
- The faculty must not see who joined.

### P2 · Graph engine (18 Jan → 14 Feb)

Built and tested on the sample curriculum, so this phase does not wait for the course material.

**Exit:**

- Items are tagged to concepts automatically.
- Each student has a `concept_state` rebuilt by replay.
- The graph-health metric (G6) is reported weekly.
- Exams can be scoped by concept, ready for mid-semester exams.

| Anurag                                                                                                                                                                              | Vaibhav                                                                                                                                                                                                                                |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| - [ ] Embeddings in pgvector for chunks and concepts (D-G5)                                                                                                                         | - [ ] `concept_state` projection, a pure and versioned fold. It covers concept memory R̄, confidence-conditioned BKT, Elo with a falling K, misconception Beta counts and calibration, and `engine:rebuild` and `engine:check` cover it |
| - [ ] Tagger cascade in `packages/ingest`: alias → fuzzy → BM25 → embedding with a margin → LLM picking from the list (3 votes, cached as an event) → human review queue; versioned | - [ ] Ready-to-learn (frontier) API with hysteresis (0.8 / 0.95) and the backward gap check after a failure                                                                                                                            |
| - [ ] Edge-drafting pipeline: RefD, first-mention order, syllabus order and an LLM vote → a person approves; DAG check                                                              | - [ ] `concept_state` read API and analytics endpoints, fixtures first (mastery, calibration, misconceptions, workload)                                                                                                                |
| - [ ] **PDF upload** → per-page chunks → tagging. Moved up from M2, because the course material will probably arrive as PDFs or slides                                              | - [ ] Publish `ingest.requested` from uploads and edits; item reconciliation                                                                                                                                                           |
| - [ ] Cloze and short-answer generation; `gradeShortAnswer()`                                                                                                                       | - [ ] Review screens and grading path for cloze and short answer                                                                                                                                                                       |
| - [ ] Item quality set (about 30 hand-checked chunks); tagger accuracy on it                                                                                                        | - [ ] Evaluation harness: next-answer log loss, AUC and calibration against a baseline, run on synthetic students now and on the cohort weekly                                                                                         |
|                                                                                                                                                                                     | - [ ] Exams scoped by curriculum and concept (C6); an opt-in daily reminder email                                                                                                                                                      |

### P3 · The graph for students, and the experiment (15 Feb → 14 Mar)

**Exit:**

- Students see their map and a "learn next" list.
- Teaching engine v1 works, with `taught` events and a holdout group.
- The Paper 3 experiment is pre-registered and running.

| Anurag                                                                                                                 | Vaibhav                                                                                                                                                                |
| ---------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| - [ ] Student map: concepts by mastery, prerequisites, misconceptions                                                  | - [ ] **Paper 3 randomisation:** for each "Sure + wrong", within each student, either an early re-test (1–7 days) or the normal FSRS schedule; arm logged on the event |
| - [ ] Concept pages: what the concept is, its items, the student's evidence                                            | - [ ] Pre-register the experiment on OSF with the faculty **before** it starts                                                                                         |
| - [ ] Today page: "learn next" and "weak spots" from the frontier API                                                  | - [ ] Daily plan: value per minute, greedy fill of the time budget, new-concept cap tied to the backlog                                                                |
| - [ ] Teaching engine v1: RAG over the student's and the course's chunks, with citations and refusal below a threshold | - [ ] `taught` and `explained` events through `learning_events` (G3: teaching never raises mastery)                                                                    |
| - [ ] Teach flow (explain → check with a question → back to review); misconception explanation; hint ladder            | - [ ] Holdout assignment and the teaching-effect report                                                                                                                |
|                                                                                                                        | - [ ] Item statistics across students (difficulty, flagging bad items) under D-G1                                                                                      |

**Engine freeze from 15 February.** While the experiment runs, any change to a formula, a threshold or the scheduler ships as a new version, is logged, and is agreed by both of us. Never silently. This keeps Paper 3's two arms comparable.

### P4 · Product features (15 Mar → 25 Apr)

Kept from the master plan, now after the study work. Answers from these features carry their own `context`, so the analysis can include or exclude them.

| Anurag                                                                                  | Vaibhav                                                                                                                                    |
| --------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| - [ ] Photos of handwritten notes → Gemini vision → a markdown note → the same pipeline | - [ ] Duels: [built ahead of plan](features/quiz-duel/IMPLEMENTATION_PLAN.md), without `recordReview()` (D-67); to do: matching by meaning |
| - [ ] Consent and privacy settings for matching                                         | - [ ] Peer matching, with complementary mastery as an opt-in signal                                                                        |
| - [ ] Profile and match screens                                                         | - [ ] Block, report and rate limits before any match is shown                                                                              |
| - [ ] Embedding and moderation hooks for the matching worker                            | - [ ] Load checks: queue, realtime, duels                                                                                                  |
| - [ ] Landing page and public onboarding                                                | - [ ] LLM cost per student per day in the weekly report                                                                                    |

### P5 · End of semester and the papers (26 Apr → 30 Jun)

| Anurag                                                                       | Vaibhav                                                                                                                                        |
| ---------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| - [ ] Delayed retention test with the faculty, before the end-semester exams | - [ ] Data freeze at the end of the semester; final `research:export`                                                                          |
| - [ ] Paper 1: related work and writing                                      | - [ ] Paper 1: models with and without confidence (FSRS-6, logistic and Elo baselines), ablations, calibration, bootstrap confidence intervals |
| - [ ] Paper 2: datasheet, licence and the de-identification check            | - [ ] Paper 2: release scripts and baseline scripts                                                                                            |
| - [ ] Full security pass on web and APIs; DPDP review                        | - [ ] Paper 3: mixed-effects logistic regression as pre-registered                                                                             |
|                                                                              | - [ ] One command that regenerates every number in the papers                                                                                  |

**Together:** an arXiv preprint of Paper 1 by the end of June.

## 5. The course graph sprint (on hold until the material arrives)

**What is ready before the material arrives:**

- the curriculum file format
- the import command
- the tagger
- the edge-drafting pipeline
- PDF upload

All of them are tested on the sample curriculum.

**On the day the material arrives:**

| Day  | Anurag                                                                                                                                 | Vaibhav                                                                                      |
| ---- | -------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| 0–3  | Upload the material; draft the concept list (names, aliases, one-line definitions, sections, weights from past papers or the syllabus) | Make sure uploads go through the worker and are tagged                                       |
| 3–6  | Run the edge pipeline; prepare the edge list for review                                                                                | Generate a **shared course item bank** from the material (see below)                         |
| 6–9  | The **faculty reviews concepts and edges** (one sitting, about an hour); fix and import as version 1                                   | Re-tag existing items; replay `concept_state` for all students; check it with `engine:check` |
| 9–14 | Spot-check the item bank with the faculty; release it to enrolled students                                                             | Turn on the student map, the frontier and exam scope for the course                          |

**Why a shared course item bank matters:** today every item comes from one student's own notes, so no two students answer the same question. Elo item difficulty, distractor validation (contribution 5) and the dataset paper all need many students answering the **same** items. The course bank, drawn from the faculty's material, gives that. Students' own notes stay in use beside it.

If the material comes late, students keep revising their own notes. Nothing collected in the meantime is wasted, because of replay.

## 6. Decisions and questions

| #    | Decision or question                                                                     | Recommendation                                                                                                                                                             | Owner   | Due                  |
| ---- | ---------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------- | -------------------- |
| D-G1 | Cross-student data                                                                       | Pooled, pseudonymous statistics only                                                                                                                                       | Vaibhav | 5 Jan                |
| D-G3 | Concept and curriculum schema                                                            | As in master-plan §5.1                                                                                                                                                     | Anurag  | 5 Jan                |
| D-G4 | `learning_events` contract                                                               | Append-only, next to `review_log`                                                                                                                                          | Vaibhav | 5 Jan                |
| D-G5 | Embedding model                                                                          | `gemini-embedding-001` at 768 dimensions                                                                                                                                   | Anurag  | 5 Jan                |
| D-R1 | Ask confidence before the options for every item, or randomise before vs after for some? | Discuss with the faculty. Randomising would answer "does _before_ matter?", which our search found nobody has tested. It changes the review screen, so decide before S-day | Both    | 12 Jan               |
| D-R2 | Can data from before ethics approval be used?                                            | Ask the committee. Until it answers, assume no, and keep that data out of the export                                                                                       | Vaibhav | With the application |
| D-R3 | The delayed retention test: when, which items, whose time                                | A short test in the last teaching week, before the end-semester exams                                                                                                      | Anurag  | 15 Feb               |

**Questions for the faculty (P0 meeting):**

1. The exact start date, mid-semester exam dates and end-semester exam dates.
2. Which courses, how many students, and when the material can be shared.
3. Which ethics committee to apply to, and how long approval takes.
4. Whether we may run the retention test in class time.

## 7. Research track

| Paper                                                                                            | Data it needs                                       | Ready from | Target (all dates to be checked on official sites)                                                  |
| ------------------------------------------------------------------------------------------------ | --------------------------------------------------- | ---------- | --------------------------------------------------------------------------------------------------- |
| 1. Does confidence before the options improve recall prediction?                                 | Item-level answers from S-day                       | June 2027  | arXiv preprint in June; a 2027 short paper or workshop with a deadline after June, or EDM/AIED 2028 |
| 2. Dataset: pre-option confidence, wrong option chosen, prerequisite graph, months of forgetting | The full semester plus the course graph             | July 2027  | LAK28 (about late September 2027) or an EDM poster                                                  |
| 3. Randomised early re-test for "Sure + wrong"                                                   | The experiment, 15 Feb → May, plus the delayed test | June 2027  | EDM or AIED 2028 (about February 2028)                                                              |

## 8. Startup track

The master plan's §8 stays. Its December targets have passed, so incorporation and registrations move to January. Anurag leads, in a fixed weekly slot, so the startup work never takes build time in P0–P2.

## 9. Risks

| Risk                                                | What we do                                                                                                                                                |
| --------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Staging isn't ready by S-day                        | It is Vaibhav's first task. If it slips, students join late; we do not launch without backups                                                             |
| Ethics approval comes late                          | Submit in P0; the app can be used, but no research export runs until approval (D-R2)                                                                      |
| The course material comes late                      | Students use their own notes; the graph applies by replay when it arrives                                                                                 |
| Few students take part, or they stop                | Participation can't affect marks. Make the app useful in itself, with reminder emails and exam mode for mid-semester exams; report weekly active students |
| Students answer different items                     | The shared course item bank (§5)                                                                                                                          |
| An engine change mid-semester spoils the comparison | Engine freeze from 15 February (P3)                                                                                                                       |
| Real student data is lost or leaked                 | Backups with a tested restore, and a minimum security check before S-day (P1)                                                                             |
| LLM costs with about 60 students                    | Per-user budgets (built); cost per student in the weekly report                                                                                           |
| Product features crowd out study work               | P4 starts only after the P3 exit; anything for the study wins any clash                                                                                   |

## 10. Weekly rhythm

- **Sync:** 15 minutes each week covering last week against this plan, next week, blockers and any date that moves.
- **Faculty:** a short update every two weeks.
- **Plan changes:** in a PR both of us approve.
