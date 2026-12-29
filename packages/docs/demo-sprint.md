# Demo sprint: ready for the presentation on 2 January 2027

> **Dates:** Tue 29 Dec 2026 → Fri 1 Jan 2027 · **Presentation:** Sat 2 Jan 2027 · **Team:** Anurag Deshmukh · Vaibhav Chaubey
> **Goal:** a clean, live demo of the application we first planned: confidence-aware spaced repetition from a student's own notes. It should include the pieces the original abstract still listed as "next": the FSRS-6 vs SM-2 comparison, PDF import, the progress dashboard and the teaching assistant.
> **After the demo:** back to [development-plan.md](development-plan.md). Its P0 moves to 3–8 January, and S-day (18 January) does not move.

---

## 1. What the demo has to show

The original plan ([build-plan.md](build-plan.md), and the first abstract) promised this loop:

1. A student writes notes.
2. An LLM writes MCQs from the notes.
3. The student states confidence before seeing the options.
4. FSRS-6 schedules the next review.
5. A confident wrong answer is treated as a misconception and comes back the next day.
6. Exam mode forecasts recall on the exam day.
7. A dashboard shows calibration and misconceptions.
8. A teaching assistant explains mistakes from the student's own notes.
9. An evaluation compares FSRS-6 with SM-2.

**Already working (on `master` or on `feat/demo-ui-polish`):**

- accounts
- notes
- MCQ generation in the background with live updates
- the review screen (confidence first)
- FSRS-6 and SM-2
- the misconception retest
- the daily queue (time budget, interleaving)
- exam mode with forecasts
- synthetic students
- the redesigned UI
- the progress page (memory per note, calibration by confidence level, open misconceptions)

**Missing for the demo, in priority order:**

| #   | Piece                                                                                                                      | Why it matters on stage                                                       | Owner   |
| --- | -------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------- | ------- |
| 1   | UI redesign merged into `master`                                                                                           | Everything else builds on it                                                  | Anurag  |
| 2   | Staging live, with a demo account                                                                                          | Demo from a real URL, not a laptop                                            | Vaibhav |
| 3   | **FSRS-6 vs SM-2 evaluation** on simulated students: log loss, RMSE (bins), AUC                                            | The research result the faculty will ask for; it was the original "next step" | Vaibhav |
| 4   | **Misconception explanation from the student's own notes** ("you were sure of X; your notes say Y"), with the source shown | The teaching assistant, in its most convincing form                           | Anurag  |
| 5   | **PDF import**: upload → text per page → questions that cite their page                                                    | The faculty's course material will arrive as PDFs or slides                   | Anurag  |
| 6   | **Evaluation page** in the app: the comparison chart, plus calibration over time (Brier score)                             | Turns item 3 into something the audience can see                              | Vaibhav |
| 7   | Demo content: one realistic note set and one lecture PDF in a CS subject, plus a seeded history                            | The dashboard needs numbers; the live part needs good questions               | Both    |

**Stretch, only if 1–7 are done by Thursday night:**

- cloze items (Anurag)
- the misconception recovery rate on the evaluation page (Vaibhav)

**Cut for this demo** (each stays in the development plan): quiz duels, ghost text, live co-editing, sharing, short-answer grading, the concept graph.

Duels are the one that hurts. A server-authoritative realtime match is too big to finish safely in three days. We show it as "next" on a slide instead.

## 2. Who builds what, day by day

Each of us works in our own folders, so our parallel Claude sessions never edit the same files:

- **Anurag:** `packages/ingest`, `packages/llm`, `apps/web/app/notes`, `apps/web/app/progress`, and new components.
- **Vaibhav:** `eval/`, `deploy/`, `apps/web/app/review`, and a new `apps/web/app/evaluation`.
- **Shared** (`packages/contracts`, `packages/db`): only in the agreed shapes from Tuesday night.

### Tuesday 29 Dec, evening: set-up (1–2 hours)

| Anurag                                                                                                                                         | Vaibhav                                                                                                                                               |
| ---------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| - [ ] Open the PR for `feat/demo-ui-polish`, wait for CI (the e2e tests cover the old "buttons don't work" report), merge                      | - [ ] Start the VM: `deploy/setup-vm.sh`, `VM_HOST`, secrets, Gemini key                                                                              |
| - [ ] Write the Zod shape for the explanation API (input: item ID; output: explanation, quoted source passage, note title, page) and a fixture | - [ ] Write the JSON shape of the evaluation report (per scheduler: log loss, RMSE (bins), AUC, number of reviews; Brier score by week) and a fixture |

**Together (30 minutes):**

- Agree on this plan and the demo story (§3).
- Each person creates a branch per feature from the new `master`.

### Wednesday 30 Dec: the two big builds

| Anurag                                                                                                                                                                        | Vaibhav                                                                                                                                                                                                       |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| - [ ] **PDF import:** an upload button on the notes page; text extraction per page; a source with page numbers; chunks carry the page; the existing generation job runs on it | - [ ] **Staging live** over HTTPS; migrations; `db:seed` demo account; smoke test the whole loop on the server                                                                                                |
| - [ ] Questions from a PDF show "page N" in the reveal                                                                                                                        | - [ ] **`npm run eval:compare`:** replay the simulated students' review logs through FSRS-6 and SM-2, predict each next answer, and compute log loss, RMSE (bins) and AUC with bootstrap confidence intervals |
| - [ ] Fix `startOfLocalDay` in `packages/llm` (30 minutes)                                                                                                                    | - [ ] Check the evaluation against the hidden forgetting rates of the simulated students                                                                                                                      |

**By 9 pm:** both features merged into `master` with CI green, and staging redeployed.

### Thursday 31 Dec: the teaching assistant and the evaluation page

| Anurag                                                                                                                                                                                                                                             | Vaibhav                                                                                                                                           |
| -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| - [ ] **`explainMisconception()`** in `packages/llm`: input is the wrong option chosen and the item's own source chunk; output is a short explanation that quotes the note. If the chunk doesn't support an answer, it says so instead of guessing | - [ ] **Evaluation page** (`/evaluation`): FSRS-6 vs SM-2 bars with confidence intervals, calibration over time, a one-line plain-English verdict |
| - [ ] An "Explain from my notes" button on each misconception on the progress page; a drawer with the explanation and a link to the note (and page)                                                                                                | - [ ] Mount the same "Explain" button on the review reveal after a "Sure + wrong" answer                                                          |
| - [ ] Demo content: write the note set, choose the lecture PDF, generate and check the questions                                                                                                                                                   | - [ ] Seed a demo history on staging so the progress and exam pages show real-looking numbers                                                     |

**By 9 pm:**

- Everything merged and deployed.
- One full dry run of the demo on staging.
- A list of the bugs it found.

### Friday 1 Jan: fix, freeze, rehearse

| Time      | Anurag                                                                                                   | Vaibhav                                                                           |
| --------- | -------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------- |
| Morning   | Fix the bugs from the dry run on his side; stretch only if nothing is open                               | Fix the bugs on his side; stretch only if nothing is open                         |
| **2 pm**  | **Code freeze.** Last deploy to staging.                                                                 |                                                                                   |
| Afternoon | Slides: update the existing deck (engine and research plan) with a "What we built" slide and screenshots | Run the demo script twice on staging, timed; record a backup video of a clean run |
| Evening   | Together: a full rehearsal with the slides                                                               |                                                                                   |

**Saturday 2 Jan:** no deploys. Have the backup ready: the recorded video and a local copy running on seeded data.

## 3. The demo story (about 10 minutes)

| Min  | What we show                                                                                                                            | Feature                                         |
| ---- | --------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------- |
| 0–1  | The problem: flashcard apps can't tell a lucky guess from real knowledge                                                                | Slide                                           |
| 1–3  | Paste a short note → "Generate questions" → questions appear live                                                                       | Notes, worker, `/events`                        |
| 3–4  | Upload a lecture PDF → its questions cite their pages                                                                                   | PDF import (new)                                |
| 4–6  | Review: confidence first, then the options. Answer one "Sure" wrongly on purpose → flagged as a misconception → "Explain from my notes" | Review, misconception, teaching assistant (new) |
| 6–7  | Progress page: memory per note, calibration (was "Sure" really sure?), open misconceptions                                              | Dashboard                                       |
| 7–8  | Exam mode: set a date → predicted recall and the daily reviews needed                                                                   | Exam mode                                       |
| 8–9  | Evaluation: FSRS-6 vs SM-2 on simulated students, with the numbers                                                                      | Evaluation (new)                                |
| 9–10 | What's next: the concept graph, the study with his students, the three papers                                                           | Slides from the deck                            |

## 4. Working rules for these three days

- **Small branches, merged daily.** One feature per branch, merged into `master` by 9 pm with CI green. Nobody keeps work only on their own machine overnight.
- **Shapes before code.** The two seams (the explanation API, the evaluation report) are fixed on Tuesday night with fixtures. Each side builds against the fixture, not against the other's unfinished code.
- **Every Claude session gets the context.** Point each session at this file, at [master-plan.md](master-plan.md) §2.1 and at the feature's own folder. Give it the rule that `recordReview()` is the only write path for answers.
- **Nothing new after the 2 pm freeze on Friday.** Only fixes for bugs that break the demo script.
- **If something is not ready by Thursday 9 pm, cut it.** The demo story still works without it: PDF import and the evaluation page each have a slide fallback.
