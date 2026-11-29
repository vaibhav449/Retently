# FEATURE: Daily queue — ranker, time budget and persisted session (revision engine, Phase 3)

> Requirements only. Spec: `packages/docs/revision-engine/06-queue-ranker.md` (the full design, formulas and worked examples), `10-implementation-plan.md` Phase 3, decisions D-09, D-10, D-11, D-16. Pick #2 of the feature-picker loop; builds on VS1 (misconception override + latency medians).

## Goal

Replace the Phase 1 shim in `GET /api/review/next` ("earliest due, then oldest new") with the real daily queue: a **bounded, well-ordered, explainable** list for today, built once per local day, saved, and served one item at a time. The time budget is the single most important constraint (spec §7.5): a student with a big backlog must never be shown an hour of work.

## Background

- Today `presentNext()` picks the earliest-due card, else the oldest new MCQ. No budget, no ranking, no session, no "done for today".
- Already in place (do not rebuild): `review_sessions` table (`plan`, `meta`, `extended_count`, `UNIQUE(user_id, local_date)`), `revision_settings` (budget + timezone), `card_state.misconception_until` (VS1), `sessionProgressSchema`, `reviewSessionViewSchema`, `done_for_today { can_extend }` in the contracts, `itemsReadableBy()`, the scheduler's `retrievability()` and `stabilityDays()`.
- Not in place: `items.topic_id` and `chunks.position` do not exist yet (Anurag, Phase 3). Topic key falls back to `source:<source_id>`; new-item order falls back to newest source first, then `created_at`.

## Requirements

### 1. Candidate pools (all "today" decisions use the student's local day; cutoff = start of the next local day)

- **Due**: seen, not retired, effective due before the cutoff.
- **Misconception (open)**: `misconception_until` set and before the cutoff. Effective due = the earlier of `due_at` and `misconception_until`.
- **New**: readable by the user, never reviewed, not retired, capped at the first 200 in a fixed order.
- **Exam-due** is out of scope here (exam mode is a later feature); the ranker's exam term is 0 until then, but the feature slot and the weight stay in the code and config.
- MCQ only for now, same as today; cloze/short-answer are later features. The selection code must already respect a short-answer cap so those types can be turned on without a rewrite.
- The user's bank = items from readable sources plus items they already hold a `card_state` for.

### 2. Features and priority

Five numbers per candidate, each clamped: `overdue_pressure` (0–10, relative to stability, capped), `exam_term` (0 for now), `misconception_flag` (0/1), `topic_weakness` (0–1, mean retrievability of the user's seen items in that topic), `coverage_debt` (1 for never-reviewed). Priority = weighted sum with the default weights from config (1.0, 2.0, 5.0, 1.0, 0.5). Ordering is deterministic: priority desc, then stability asc, then item id asc. Works for any scheduler version (use the scheduler registry, not FSRS directly).

### 3. Time budget -> slots

- Budget comes from `revision_settings.dailyBudgetSec` (default 900 s, bounds 300–3600); a user with no row gets the default.
- Per-item cost = the user's median latency for that item type (or a prior: 20 s MCQ/cloze, 60 s short) clamped 5–120 s, plus 10 s for reading the reveal.
- Slots N = floor(budget / average cost over the last 100 solo reviews; prior 30 s). Default result: N = 30.
- After selection, trim lowest-priority non-reserved items while total cost exceeds 1.15 x budget.

### 4. Selection (cap, reserve, remainder — D-09, not hard quotas)

- New items <= 25% of N and only in slots old items don't need.
- Old pool >= N means no new items (backlog override); the plan records `backlog: true`.
- A 15% reserve of slots for misconception retests; extra misconceptions compete in the old pool where their weight puts them first.
- Cold start: a user with fewer than 20 solo reviews gets the new-item cap lifted to N.
- A session may be shorter than N on a light day; that is intended.

### 5. Interleaving

Reorder the selected items so no two consecutive items share a topic when avoidable, staying as close to priority order as possible (greedy: highest priority whose topic differs from the last). Nothing lost, nothing duplicated.

### 6. Persisted session

- `POST /api/review/session`: get-or-create today's row. First call of the day builds and saves the plan (entries with item id, category review/misconception/new, topic key, priority, features; meta with ranker version, config hash, N, qNew, qOld, misReserve, backlog, avg cost). Later calls return the saved plan with fresh progress. Safe under two concurrent calls (one row, one plan).
- Response matches the existing `reviewSessionViewSchema` (budget, remaining seconds, planned, done, composition).
- `GET /api/review/next`: first plan entry that is not yet answered (a solo `review_log` row for that item since the session was created), not pending, not retired and still eligible. Entries whose card changed outside the session (e.g. answered elsewhere) and are no longer due are skipped silently. The payload shape the review screen already consumes does not change.
- When every entry is answered or skipped: return `done_for_today` with `can_extend` true if the pools still hold candidates.
- `POST /api/review/session/extend` ("study more"): add another N from candidates not already in the plan, with the new-item cap lifted; increment `extended_count`; never repeat an item.
- A new local day creates a new session; yesterday's leftovers are just back in the pool (no carry-over logic). Items created or an exam changed mid-day appear tomorrow or on extend.
- Two tabs see the same plan; the existing 30 s duplicate-answer guard still applies.

### 7. Explainability

Each plan entry keeps its features so the review screen can show one "why am I seeing this" line chosen by the largest weighted contribution (misconception / overdue / weakness / coverage messages as in the spec §10). Show it on the review screen with the existing category badge.

### 8. Review screen

- Show progress "done / planned" and remaining minutes from the session.
- Show the backlog notice when `backlog: true`.
- Show a "done for today" state with a "Study more" button when `can_extend`.
- Keep the first question fetched after hydration (D-35) and the confidence-then-options flow (D-14) untouched.

### 9. Config and structure

- All constants live in `packages/revision/src/config.ts` (the spec's `queue` block); a hash of the config is stored in each session's meta.
- Feature extraction, scoring, ranking, selection, budget and interleaving are **pure functions over in-memory arrays**; only the session builder touches the database. No wall-clock reads inside the pure parts; time and the clock are injected.
- Load strategy: one query for all of a user's seen cards (joined to type, topic, source), compute in memory; no cache, no background job.
- No schema migration and no contract change. If something truly needs one, stop and flag it (both developers must approve).

## Acceptance criteria

- **Golden ranker test**: feature vectors for items B, C, A, E, F, D from spec §9.1 rank as B -> C -> A -> E -> F -> D with priorities 6.5, 5.6, 2.0, 1.5, 0.8, 0.5. This test is never edited to make it pass.
- Spec §9.2 selection example (N=4: result B C A E), §9.3 heavy backlog (10 items: 3 misconceptions, 7 due, 0 new) and §9.4 light day (22 items) reproduce.
- Randomised selection properties (>= 3000 seeded cases, seed printed on failure): picked <= N; no duplicates; new <= 25% of N unless cold start; old pool >= N means no new; misconception reserve always honoured; no free slot while eligible old items remain; interleaving loses nothing and repeats a topic back-to-back only when unavoidable.
- Determinism: same inputs give an identical plan.
- Time zone: cutoff is correct at IST vs UTC day boundaries and when now equals the cutoff exactly.
- Integration (real Postgres): get-or-create is idempotent under concurrent calls; extend never repeats an item; retired and pending items are skipped; day rollover creates a new session; a misconception set yesterday is in today's plan and flagged.
- Performance: building a session from 10 000 card_state rows takes under 150 ms.
- A user with nothing due and no items sees `nothing_due`; a brand-new user with items gets a cold-start session instead of six questions.
- Playwright: answering all items in a small plan ends in "done for today"; "Study more" adds items without repeating any.
- `npm run check` is green.

## Out of scope

Exam mode and exam-due pool, cloze and short-answer review screens, short-answer grading, analytics and the dashboard, the misconception list and teaching-bot flow, topic tagging (Anurag), tuning the weights, learned ranking, any schema or contract change, wiring the worker to real ingestion.

## Next in line (not part of this feature)

Wire the worker to the real `ingestSource()` and publish `ingest.requested` -> cloze/short-answer review screens -> exam mode -> synthetic students -> analytics and the calibration panel.
