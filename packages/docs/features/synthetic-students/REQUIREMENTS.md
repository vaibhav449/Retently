# FEATURE: Synthetic students + `npm run db:seed` (revision engine, Phase 3)

> Requirements only. Spec: `packages/docs/revision-engine/09-evaluation.md` §5 (student model, truth families, checks V1–V7), `10-implementation-plan.md` Phase 3 row "Synthetic students + db:seed", `build-plan.md` §10.4. Pick #5 of the feature-picker loop. Builds on everything merged so far: recordReview with injected clock, the daily session builder, FSRS live, the misconception override, latency medians, exam mode.

## Goal

Give the engine realistic history before real users exist. A generator creates simulated students with hidden, known memory behaviour. Each simulated day it drives the **production** code (build the day's session, answer each planned item, record the review) under an injected clock, so the database ends up looking like weeks of real use: review logs with confidence and latency, card states, misconceptions, open exams. `npm run db:seed` loads a fixed, repeatable cohort onto dev or staging.

Why it matters now: exam mode, the ranker and the misconception flow have only ever run on hand-built fixtures; the analytics dashboard and the evaluation harness need data to render and to be tested against; and the classmate cohort cannot start until a VM exists. The generator knows the truth, so later checks can compare what the engine measured with what was injected.

## Background (verified in the code)

- `recordReview()` and `getOrCreateSession()` / `nextInSession()` take an injected clock; nothing in `packages/revision` reads the wall clock. Time travel therefore works without patching.
- No `eval/` folder, no `db:seed` script exist. The only seeds are test helpers (`packages/revision/src/test/seed.ts`, `apps/web/e2e/seed.ts`) and the demo shell script.
- Items are MCQ-only in the ranker and review screen today; topics don't exist, so a topic is a source (note) via the `source:<id>` key.
- `engine:check` already verifies that `card_state` equals the replay of `review_log`.

## Requirements

### 1. The generator drives the real engine

- Per simulated day, per active student: get or create that day's session, then take items in session order and record each answer through `recordReview()` with `context = solo`. No grading, scheduling, ranking or mapping logic is re-implemented; if the generator needs it, it calls the package.
- The injected clock advances by each answer's simulated latency plus the usual reveal time, and jumps to the next simulated day. Sessions are created at the simulated time, so `review_sessions.created_at`, `reviewed_at` and due dates are all in the simulated past and consistent.
- The simulation ends at a chosen "now" (default: the real current time, at the single top-level entry point only), so on the last day items are genuinely due today and exam countdowns are live.
- No LLM call is made and no `llm_usage` row is written. Bank text comes from deterministic templates.

### 2. Students (spec §5.2, seeded RNG, `seed = hash(student id)`)

- **Hidden memory** per student: personally perturbed FSRS-6 forgetting parameters (deliberately not the engine's defaults), an ability factor, per-(student, item) difficulty, and a true recall probability drawn from the hidden state; correctness uses the MCQ guess floor (0.25).
- The hidden memory update uses its own internal grade (failure -> Again, success -> Easy if recall was very high else Good), independent of the app's confidence-based mapping.
- **Confidence** comes from a latent score from true recall plus a per-student bias (some students over-confident, some under-confident) plus noise, cut into Sure / Think so / No idea.
- **Misconceptions**: an item is misconceived at first exposure with small probability; while misconceived the student is almost always wrong and very likely Sure; after each exposure the belief is corrected with high probability and the memory restarts.
- **Latency** is log-normal around a per-type base, scaled by the student's speed and slower when recall is weaker.
- **Adherence**: each student is active on a random share of days, finishing the session most of the time and otherwise a random prefix.
- **Truth families**: most students use the perturbed-FSRS truth; a minority use an exponential half-life truth that is not FSRS-shaped, so later conclusions can be checked against a truth the engine was not built on.
- Every constant is a named config value with a doc reference; none buried in logic.

### 3. Content, topics and exams

- A bank of about 150 MCQs over 8 notes (each note is one topic), built from templates with four options each, stable option ids, and chunks/sources/items in the normal tables so everything (citations, ranker, readable-by checks) behaves as for real notes.
- New items are released over time (about 30 every 7 simulated days): an item is inserted only when the simulation reaches its release day, with `created_at` at that time, so the ranker only ever sees what the student could have seen.
- Cloze and short-answer are not generated yet (the review UI can't ask them); the type mix is a config value that defaults to MCQ-only and is documented as the switch to flip when those types ship.
- Some students create an exam during the simulation (an exam date after the simulated end, scope = some of their notes, target retention default 0.9, a few at 0.95), so exam features and the forecast have real input.

### 4. The seed command

- `npm run db:seed` at the repo root. Options: number of students, days to simulate, seed, end timestamp, a quick preset, and reset.
- Default cohort: about 20 students, 60 days, a documented mix of truth families and confidence biases. Target: finishes in under about 10 minutes on a laptop. Quick preset: 3 students, 14 days, under 60 seconds, used by tests and CI.
- **Safe by default**: it prints the target database host first and refuses any host other than localhost unless an explicit flag is passed. It never touches users who are not synthetic.
- **Repeatable**: running it again with the same seed replaces the synthetic cohort (it deletes the old synthetic users and everything they own, then rebuilds); it never duplicates.
- At least one demo student can sign in on dev/staging with a documented credential, so a person can open /review, /exams and later the dashboard as someone with a real history. Creating that credential is refused in a production environment.

### 5. Synthetic users are unmistakable

- Every synthetic user has one reserved marker (a reserved email domain such as `synthetic.invalid`) and one shared predicate/filter for "is synthetic", documented so future analytics, evaluation and cohort exports exclude them by default.
- A single reset command removes all synthetic users and their notes, chunks, items, reviews, sessions and exams, and nothing else.

### 6. Determinism and the hidden truth

- Same seed and same end timestamp give identical data: ids (users, sources, chunks, items, options, reviews), timestamps, answers, grades, confidences, latencies, sessions and exams. The generator therefore mints its own ids from the seeded RNG instead of random UUIDs.
- A truth sidecar is written next to the run (JSON lines, not in the database): per review the true recall probability and whether the item was misconceived at that moment; per student the injected parameters, confidence bias, speed, adherence and truth family. This is what later checks (oracle prediction, bias recovery, misconception detection) compare against. The sidecar contains nothing about real users.

### 7. Structure

- Lives in a new `eval/` workspace package (owner: Vaibhav, per the spec layout) with `synth/` for this feature; the evaluation harness itself (`replay/`, `metrics/`, `experiments/`) is a later feature and must not be started here.
- No schema migration and no contract change. Any need for one stops the work and gets flagged.
- The generator depends on the revision, scheduler, db and contracts packages through their public exports only.

## Acceptance criteria

- **V6 (replay equivalence)**: after seeding, `engine:check` reports zero mismatches for every synthetic user, and every open `misconception_until` matches the latest review.
- **V7 (determinism)**: two runs with the same seed and fixed end produce identical data across `review_log`, `card_state`, `review_sessions`, `exams` and the bank (compared field by field, ignoring only database-assigned columns).
- **Ran the real engine**: a test spies that every answer went through `recordReview()` and every session through the session builder, and that `llm_usage` is empty.
- **Statistical shape** (small seeded cohort, loose documented bounds): overall solo accuracy is plausible, not near 0 or 1; over-confident students show a higher Sure share than under-confident ones; some Sure + wrong events occur at first exposures and most recover on later reviews; Easy and Again both occur; sessions per student roughly match their adherence; reviews exist on most simulated days for active students.
- **Time is honest**: no `reviewed_at` after the simulated end, no item reviewed before its release, no review in the future relative to its session; the last simulated day has items due now and exam countdowns match the end timestamp.
- **Exam integration**: at least one synthetic student's session plan contains exam-weighted entries, and its exam forecast returns a real status (not `no_items`).
- **Pages populate**: signing in as the demo student, /review serves a real session and /exams shows a forecast (Playwright smoke).
- **Safety**: running against a non-localhost database without the flag exits non-zero before writing; reset removes only synthetic data (a real user with notes and reviews is untouched in the test); re-running never duplicates.
- **Truth sidecar** exists, matches the database row counts, and is identical across same-seed runs.
- Quick preset runs inside the normal integration CI job; `npm run check` is green.

## Out of scope

The replay harness, metrics and experiments E1–E5, checks V1–V5 (the sidecar only makes them possible), parameter fitting, the classmate cohort, analytics endpoints and dashboard panels, duel answers in the histories, cloze and short-answer items, any LLM use, a migration or contract change, a UI for the seed.

## Next in line (not part of this feature)

Analytics endpoints and the calibration-curve panel (synthetic data makes the curve visible, and V4 can check measured bias against the injected bias) -> start the evaluation harness (`eval/replay`, V1) -> auto-regeneration on note edit -> duels -> cloze and short-answer screens once Anurag's side lands.
