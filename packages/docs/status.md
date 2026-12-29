# Project status and remaining work

> **Superseded order of work:** from 2026-12-03, what comes next and who builds it is in [master-plan.md](master-plan.md). Sections 1 and 2 below remain a record of what was built on 2026-12-01.

As of 2026-12-01, from the code on `master` (`c6cb1e5`). [task-distribution.md](task-distribution.md) is the plan; this page says where we are against it and who does what next.

## 1. What is built

All four CI jobs (lint/typecheck/test/build, migrations, integration, end-to-end) are green on `master`. There are 83 test files. Nothing is deployed: the deploy job is skipped until the `VM_HOST` variable is set.

### The product loop works end to end

A student signs up (18+ only), writes a note, clicks "Generate questions", answers MCQs with a confidence level, and gets a daily queue that adapts to their answers. They can set an exam date and see a forecast for it.

| Area                   | What exists                                                                                                                                                                                                                                                                                                     | Built by |
| ---------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------- |
| Foundation             | npm workspaces + Turborepo, strict TypeScript, ESLint, Prettier, Vitest, Playwright; Docker Compose (Postgres + pgvector, RabbitMQ); CI; production compose, Caddy and VM scripts (configuration only)                                                                                                          | both     |
| Database and contracts | Prisma 7 schema and migrations: users, sessions, documents, sources, chunks, items, `review_log`, `card_state`, `review_sessions`, `review_pending`, `revision_settings`, `exams`, `llm_usage`. Zod contracts and fixtures for items, citations, the review API, jobs, events, exams and the WebSocket envelope | both     |
| Accounts               | Better Auth with email and password, date of birth, the 18+ gate, and a realtime token for the sockets                                                                                                                                                                                                          | Anurag   |
| Notes                  | List, create, rename and delete; TipTap editor with autosave (`content_json` and `content_md`, versioned)                                                                                                                                                                                                       | Anurag   |
| LLM                    | `packages/llm`: one call path through the Vercel AI SDK and Gemini, a price table, a `llm_usage` row per call, and a per-user daily budget                                                                                                                                                                      | Anurag   |
| Ingestion              | `packages/ingest`: heading-aware chunker, one MCQ per chunk through structured output, idempotent, retires and revives chunks, stops cleanly when the budget runs out                                                                                                                                           | Anurag   |
| Queue and worker       | `packages/messaging` and `apps/worker`: "Generate questions" returns `202` at once, the worker generates in the background with retries, a parking lot and follow-up runs for long notes, and the result appears on the note page over `/events`                                                                | Vaibhav  |
| Realtime               | `apps/realtime`: authenticated `/events` socket that forwards each user's events from RabbitMQ; `subscribe()` client                                                                                                                                                                                            | Vaibhav  |
| Scheduler              | `packages/scheduler`: FSRS-6 (active), SM-2, and the Phase 1 placeholder, behind one pure interface, with replay                                                                                                                                                                                                | Vaibhav  |
| Recording a review     | `recordReview()`: grading, confidence × correctness × speed → grade, one transaction, advisory lock, idempotent replay; misconception override; fast/slow against the student's own median latency; `npm run engine:rebuild` and `engine:check`                                                                 | Vaibhav  |
| Review                 | `GET /api/review/next`, `POST /api/review/answer`, `/review` screen (confidence first, then options, then the reveal), a "why am I seeing this" line                                                                                                                                                            | Vaibhav  |
| Daily queue            | Ranker with five weighted features, time budget, new-item cap, misconception reserve, backlog override, interleaving; one persisted plan per student per local day; "Study more"                                                                                                                                | Vaibhav  |
| Exam mode              | `exams` table and API, exam term and exam-due pool in the ranker, forecast by simulation (required and recommended reviews a day, status sentence), setup, list and forecast screens                                                                                                                            | Vaibhav  |
| Synthetic students     | `eval/synth` and `npm run db:seed`: simulated students with hidden forgetting parameters, driven through the real engine over weeks of history; demo login `demo@synthetic.invalid`                                                                                                                             | Vaibhav  |
| Documentation          | Engine spec, feature briefs and plans, and learning notes in `packages/docs/`                                                                                                                                                                                                                                   | Vaibhav  |

### Known issues on what is built

- **A flaky CI step.** The QA7 timing check (building a 10,000-card session in under 150 ms) fails about one run in three on GitHub's machines (154 ms and 160 ms so far) and is about 300 ms on a laptop. Prisma's row mapping is most of the cost. Owner: Vaibhav.
- **A bug in Anurag's `packages/llm`.** `startOfLocalDay` in `day.ts` returns 23:00 of the previous day when a time zone skips local midnight (America/Santiago on 2026-09-06, America/Havana on 2026-03-08). It affects the daily LLM budget window in those zones only. `packages/revision` has a correct version in `time.ts`. Owner: Anurag.
- **Uncommitted UI redesign.** The `notes-ui` worktree (branch `feat/ui-reactbits`, based on an old commit) holds 47 staged files, about 5,000 lines, never committed. It will conflict with everything merged since. Needs an owner decision.
- **Nothing is deployed.** No VM, so no staging; the "exit" checks of Phases 0 and 1 have not been run on a server.

## 2. What is left

Taken from [task-distribution.md](task-distribution.md), with the done items removed.

| Phase                     | Left                                                                                                                                                                                                                                                                                                                                                    |
| ------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 0–1 loose ends            | A VM and staging (web, Postgres, RabbitMQ, realtime); CODEOWNERS; a sign-off of the "before Phase 0" decisions                                                                                                                                                                                                                                          |
| 2 Collaboration and files | Hocuspocus `/collab` with Yjs; presence and cursors; sharing and `document_access`; folders; `document.changed` on store; PDF upload, storage and ingestion with page numbers; embeddings in pgvector; the citation payload and `<Citation>` component; publishing `ingest.requested` from uploads and edits; item reconciliation when a source changes |
| 3 Engine, the rest        | Cloze and short-answer items; the review screens for them; `gradeShortAnswer()` and its worker path; topic tagging (`topics`); the item quality set; RAG core and its retrieval eval set; recruiting the classmate cohort                                                                                                                               |
| 4 Analytics and teaching  | Four analytics endpoints and the calibration-curve page; dashboard layout and the other panels; chat UI with citations; the misconception flow                                                                                                                                                                                                          |
| 5 Duels and ghost text    | Duel tables, lobby, server-authoritative match runtime, duel UI, consent gate, a Playwright duel test; ghost text and the two-browser co-editing tests                                                                                                                                                                                                  |
| 6 Evaluation, hardening   | Evaluation harness (replay `review_log` through FSRS and SM-2, log loss and RMSE per bin, calibration over time); load checks; LLM cost per student; security pass; DPDP review; a clean demo script; one command that regenerates every number in the write-up                                                                                         |
| Stretch                   | Vaibhav: random matchmaking and the peer-matching proposal. Anurag: browser extension spike                                                                                                                                                                                                                                                             |

## 3. Who does what next

This follows the ownership table in task-distribution §3. The split is uneven, because Vaibhav's lane is further along: Anurag has far more left (Phases 2–4 are mostly his). Section 3.3 proposes moving some work, but, per the working rules, nothing moves from one person's list without that person's agreement.

### 3.1 Vaibhav

| Order | Task                                                                                                                                                                                                                     | Blocked on                                                 |
| ----- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------- |
| 1     | Analytics endpoints (mastery, calibration, misconceptions, workload) with contracts and fixtures first, then the calibration-curve page. Brief: [features/analytics/REQUIREMENTS.md](features/analytics/REQUIREMENTS.md) | Nothing                                                    |
| 2     | Fix the flaky QA7 step: first stop it failing CI at random, then speed up the session build (raw SQL for the two biggest reads)                                                                                          | Nothing                                                    |
| 3     | Get a VM running (`deploy/setup-vm.sh`, set `VM_HOST` and the secrets, add `GOOGLE_GENERATIVE_AI_API_KEY` to the VM's `.env`), then run the Phase 0 and 1 exit checks on it                                              | Anurag, for the web staging side                           |
| 4     | Review screens and grading for cloze and short answer; the `gradeShortAnswer()` worker path                                                                                                                              | Anurag's item types and `gradeShortAnswer()`               |
| 5     | Publish `ingest.requested` on `document.changed` and from the upload route; item reconciliation                                                                                                                          | Anurag's `document.changed` and uploads                    |
| 6     | Phase 5 duels: tables, lobby on `/events`, match runtime in `apps/realtime`, duel UI, `recordReview({ context: 'duel' })`, consent gate, Playwright                                                                      | Nothing; can start after 1 and 2                           |
| 7     | Phase 6 evaluation harness, calibration over time, load check for duels                                                                                                                                                  | The cohort's data, plus the synthetic data that exists now |
| 8     | Run the classmate cohort recruitment with Anurag                                                                                                                                                                         | A staging deploy (item 3)                                  |

### 3.2 Anurag

| Order | Task                                                                                                                                                                                                | Blocked on                                           |
| ----- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------- |
| 1     | Merge or retire the `notes-ui` redesign: commit it on a fresh branch from `master`, resolve the conflicts, open a PR (or say it is dropped). Fix the `llm` DST bug at the same time (small)         | Nothing                                              |
| 2     | Topic tagging (`topics`, `items.topic_id`), cloze items and short-answer items with a rubric, `gradeShortAnswer()`. These unblock Vaibhav's item 4 and the exam scope upgrade                       | Nothing                                              |
| 3     | `/collab`: Hocuspocus, Yjs state, presence and cursors; then sharing, with `canAccessSource()` extended (Vaibhav reviews); folders; `document.changed` on store                                     | Nothing                                              |
| 4     | PDF upload (object storage, signed URLs, upload screen), PDF → per-page chunks with page numbers; lock the embedding model; embeddings in pgvector; the citation payload and `<Citation>` component | Item 3 for `document.changed`; an embedding decision |
| 5     | RAG core and chat UI with citations; the retrieval eval set; the item quality set                                                                                                                   | Items 2 and 4                                        |
| 6     | Dashboard layout and the mastery, misconception, forecast and workload panels, built against Vaibhav's analytics fixtures; the misconception flow                                                   | Vaibhav's analytics contracts (his item 1)           |
| 7     | Ghost text and the two-browser Playwright tests                                                                                                                                                     | Item 3                                               |
| 8     | Phase 6: LLM cost per student, security pass, DPDP review, load check of concurrent editors                                                                                                         | Everything above                                     |

### 3.3 Proposed rebalancing (needs Anurag's agreement)

Vaibhav has room, and these sit next to his work. Each is a proposal; none starts without a yes.

| Task, from Anurag's list                                               | Why Vaibhav                                                                                       | Effect                                         |
| ---------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------- | ---------------------------------------------- |
| The upload route's job publishing and the VM-side file storage setup   | He owns the queue, the worker and the VM; the upload route only has to publish `ingest.requested` | Removes a dependency between the two lanes     |
| Dashboard panels for mastery, misconceptions and workload (the charts) | He is writing the endpoints and the calibration chart already; Anurag keeps the layout and chat   | Frees about a week of Anurag's Phase 4         |
| The item quality set (about 30 hand-checked chunks)                    | It is the evaluation side of the ingest work and needs the synthetic-student tooling              | Anurag keeps the prompts; Vaibhav checks items |

### 3.4 Together

- Decide the "before Phase 0" items that were never written down, and add CODEOWNERS.
- Recruit the classmate cohort once a staging deploy exists: spaced-repetition data needs calendar time, so this gates the Phase 6 evaluation.
- A 15-minute sync each week, as in the working rules.

## 4. Order of work, and why

1. **This week:** Vaibhav starts analytics and fixes the QA7 flake; Anurag resolves the redesign branch and starts topics and the new item types. Both unblock the other side.
2. **Next:** Vaibhav gets the VM up; Anurag builds collaboration. A deployed staging is the biggest single risk to the plan, since nothing has run on a server yet.
3. **Then:** Vaibhav moves to the cloze and short-answer review path as Anurag's item types land, then duels. Anurag moves to PDFs, embeddings, RAG and the dashboard.
4. **The cohort should start as soon as staging works.** Everything in Phase 6 depends on real review data, and that cannot be hurried.
