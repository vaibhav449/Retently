# FEATURE: Exam mode — set an exam date, get a queue and a forecast aimed at that day (revision engine, Phase 3)

> Requirements only. Spec: `packages/docs/revision-engine/07-exam-mode.md` (formulas, worked tables, API shapes, edge cases), `06-queue-ranker.md` §3.2 and §6, `03-data-model.md` §2.3, decisions D-04, D-05, D-20, D-22. Pick #4 of the feature-picker loop. Builds on the queue ranker (#2), which already has the `exam` feature slot, weight (2.0), `tauDays`/`scopeShare` config and a fixed `0` where exam mode plugs in.

## Goal

The strongest demo point in the spec (§7.6): instead of "this is due in 6 days", the app says "your predicted recall on 12 November is 74%, and you need 12 reviews a day to reach 90%". A student sets an exam date and the notes it covers; from then on the daily queue favours those notes as the exam approaches, and an exam screen shows the forecast and the daily workload needed.

## Background (verified in the code)

- The ranker computes `exam: 0` in `features.ts`; the weight and constants live in `config.ts`; topic key is `source:<id>` via `topicKeyOf()` until Anurag adds `items.topic_id`.
- No `exams` table, no exam routes, no exam screen exist. `scheduler.retrievability(state, at)` already accepts any future time, so `R_exam` needs no new model.
- Contract and migration changes are needed (below), so this is a jointly-owned-package PR.

## Requirements

### 1. Data and scope

- New `exams` table per `03-data-model.md` §2.3: id, user, local `exam_date`, scope, `target_retention` (0.8–0.97, default 0.9), created_at, index on (user, exam_date); deleting a user deletes their exams.
- **Scope deviation (topics don't exist yet):** an exam's scope is a list of **topic keys**, the same keys the ranker uses (`source:<id>` today, topic ids when Anurag's tagging lands), not a uuid array of topic ids. Validated in the API: non-empty, every key readable by the user. Record this in `11-decisions.md` and flag it in the PR.
- Multiple concurrent exams are allowed; an item covered by several takes the maximum exam term. Past exams are inactive for the queue and hidden by default; history stays.
- `exam_at` = start of `exam_date` in the user's time zone (`revision_settings.timezone`); "today or later" validated in that zone.

### 2. Exam API (`apps/web/app/api/exams`, owner-checked, 404 for other people's)

- `POST /api/exams`, `GET /api/exams` (active first), `PATCH /api/exams/:id`, `DELETE /api/exams/:id`.
- `GET /api/exams/:id/forecast` returns the `ExamForecast` shape from 07 §6, including `status`, the printed `assumptions`, and the sentence-template inputs so a UI needs no logic.
- Zod shapes + fixtures for every payload (and each of the four forecast statuses) land in `packages/contracts` **first**, so Anurag can build dashboard panel 4 against them later.
- 18+ gate and auth exactly as on the review routes.

### 3. Exam-day recall and the queue

- `R_exam(item)` depends only on stability, last review and `exam_at`; 0 for never-reviewed items. It does not "drift up" as the exam nears (D-04).
- Replace the ranker's fixed `exam: 0` with the exam term from 07 §4.1: `ramp = exp(-days/10)` times `0.5 + 0.5 x shortfall_norm`, zero outside scope or after the exam; maximum across active exams. Constants from config, none hard-coded.
- **Exam-due pool** (07 §4.2): in scope, exam in the future, not already due, `R(now) < target`. Empty at the default 0.9 by construction; non-empty only for a higher target. These join the old pool and are ranked normally.
- Never-reviewed in-scope items get the largest term and are ordered ahead of out-of-scope new items; the 25% new-item cap still applies.
- The persisted session records the exam ids and each entry's exam feature (the `reviewSessionViewSchema` already has `exam_ids`). An exam created or changed mid-day takes effect in the next session or on "study more".
- The explain line ("your exam is in 5 days and predicted recall here is 74%") is used when the exam term is the largest contributor.

### 4. Forecast (pure simulation)

- Simulate the plan forward with the production scheduler on cloned states, never mutating real state: reviews before new items, lowest `R` first, one review per item per day, midday reviews, every review graded Good, study days up to the day before the exam.
- Required capacity per day by binary search (verify that `C-1` fails and `C` passes); recommended = required x (1 + the student's own lapse rate over their last 200 solo reviews, prior 0.15 under 30 reviews); minutes per day from the average cost the ranker already computes.
- Report: if-nothing-more block with a 10-bucket `R_exam` histogram, plan block (feasible, required, recommended, minutes, per-day series, at-target counts), current pace (today's slots per day), status (`on_track` / `tight` / `behind` / `infeasible` / `exam_passed` / `no_items`).
- Edge cases from 07 §8 all behave as written: exam today (no plan, only if-nothing-more), exam tomorrow, empty scope, retired items dropping out, SM-2 users (forecast flagged `approximate`), mixed scheduler versions, past exam.
- Computed on demand; cached for 10 minutes keyed by exam, local date, target and a state hash.

### 5. Screens

- **Exam setup**: pick a date, choose which notes are covered, adjust target retention. When the target is edited, show the trade-off in plain words (raising 0.90 to 0.95 needs roughly 2.5x the stability, so far more reviews).
- **Forecast view**: one headline sentence from the status templates (07 §7), the `R_exam` histogram now vs with plan, the daily plan as bars, and the assumptions as a footnote.
- Exams list with days left, edit and delete (with an in-page confirmation). Link to it from the review screen's "done for today" state and from the app navigation.
- Review screen shows the exam-aware "why am I seeing this" line when it applies.
- Keep the confidence-then-options flow (D-14) and the first-question-after-hydration rule (D-35) untouched.

## Acceptance criteria

- **Closed form** (property test, tolerance 1e-9): `R(t,S) >= T` iff `S >= t / m(T)`; at T = 0.9, `S >= t`.
- **Goldens**: the 07 §3.1 and §3.4 tables reproduce, including the `exam_term` values.
- **Properties**: `R_exam` unchanged by time passing with no review; a review before the exam never lowers it; `exam_term` is 0 out of scope, non-decreasing as the exam nears, never above 1.
- **Plan**: deterministic; unlimited capacity maximises at-target; `C-1` fails and `C` passes; input states not mutated; `daysLeft = 0` handled.
- **Contract**: every `ExamForecast` fixture validates; each status rule produces the right template inputs.
- **Integration (real Postgres)**: creating an exam changes the next session's exam features, visible in the persisted plan; an exam-due item appears only when target > 0.9; deleting a note or retiring an item drops it from scope and forecast; another user's exam is 404.
- **API**: validation errors for past date, empty or unreadable scope, target out of range; auth and age gate.
- **Playwright**: set up an exam, open the forecast, see the status sentence and the daily plan; edit the target and see the forecast change.
- Existing ranker golden test (B C A E F D) still passes unchanged: it injects feature values directly.
- `npm run check` green.

## Out of scope

Dashboard panel 4 and the analytics endpoints (Anurag's UI, Phase 4), per-topic importance weights, essay-style exam modelling, Monte Carlo forecasts, cloze/short-answer items, topic tagging (Anurag; the scope key scheme is built to accept it later), tuning the weights, notifications or reminders about the exam.

## Next in line (not part of this feature)

Synthetic-student generator (also seeds the staging dashboards and gives exam mode realistic data) -> analytics endpoints and the calibration-curve panel -> cloze and short-answer review screens (waiting on Anurag's item types and `gradeShortAnswer`).
