# FEATURE: Analytics endpoints + the calibration-curve panel (revision engine, Phase 4)

> Requirements only. Spec: `packages/docs/revision-engine/08-analytics.md` (formulas, worked example, response shapes, tests), `10-implementation-plan.md` Phase 4, decisions D-18 and D-25, `mvp-spec-v0.2.md` §10. Pick #6 of the feature-picker loop. Panel 4 (retention forecast) already exists as `GET /api/exams/:id/forecast`; this feature builds the other four endpoints and the one panel that is Vaibhav's.

## Goal

Turn `review_log` and `card_state` into things a student can read about themselves, led by the one no competitor has: **"when you press Sure, are you actually right that often?"** Four read-only, per-student endpoints (mastery, calibration, misconceptions, workload), shapes and fixtures shipped first so a dashboard UI can be built against them, plus the calibration-curve page. The seeded synthetic cohort (pick #5) makes the endpoints return real-looking data today, with no classmates and no VM.

## Background (verified in the code)

- Nothing analytics-related exists yet: no `/api/analytics/*`, no `packages/revision/src/analytics/`, no contracts, no dashboard route, no chart dependency in the web app.
- Everything needed is already stored: `review_log` (confidence, correct, latency, context, `response`), `card_state` (state, due date, misconception_until), items, chunks, sources, exams; each card carries its own scheduler version, so `R` comes from the registry per card.
- The synthetic cohort writes a truth file with each student's injected confidence bias, which lets the calibration number be checked against a known answer.
- Topics don't exist yet; topic grouping uses the ranker's key (`src:<source id>`), displayed as "Untagged · <note title>".
- The home page links to Notes, Review and Exams only.

## Requirements

### 1. Contracts and fixtures first (additive; flag the PR as a contract change)

- Zod schemas for the four responses (`MasteryResponse`, `CalibrationResponse`, `MisconceptionsResponse`, `WorkloadResponse`) exactly as in 08 §2, §3.5, §4.2, §6, with the fixtures from 08 §8: mastery (five topics across all four bands, one untagged), calibration (well calibrated using the 08 §3.3 example, over-confident, insufficient data), misconceptions (one open, one recovering, one resolved), workload (a backlog day and a quiet day).
- CI validates every fixture against its schema. No migration. If a database index is needed to meet the performance target, stop and flag it.

### 2. Shared rules (08 §1)

- All endpoints are authenticated, 18+ gated like the review routes, and read only the caller's own data. A cross-user request is impossible by construction (no user id parameter).
- "Now" is the server clock; "today" is the student's local day (their time zone setting). Time and the clock are injected into the pure functions.
- Retired items and items outside the student's bank are excluded everywhere. Duel reviews are excluded from everything that depends on confidence or latency (calibration, misconceptions) and included in state-derived numbers (mastery, workload).
- `R` is always computed by the card's own scheduler version, at "now" (or at a future day for workload).
- Responses are cached per user in process memory for 60 s; a miss recomputes. No invalidation logic.
- The aggregation lives in `packages/revision` as pure functions over in-memory rows plus thin loaders; the routes stay thin. Every constant (nominal probabilities 0.90 / 0.60 / 0.25, bias threshold 0.05, minimum counts 10 and 30, 90-day window, mastery bands) is a named config value.

### 3. `GET /api/analytics/calibration` (the lead panel)

- Solo reviews in the window (default 90 days; optional item type filter), three confidence buckets with count, correct, accuracy, gap to the nominal probability, Wilson 95% interval and a `low_n` flag below 10.
- Brier score with the exact decomposition (reliability, resolution, uncertainty), bias, and the verdict (`insufficient_data` / `well_calibrated` / `overconfident` / `underconfident`) by the 08 §3.2 rules.
- A server-composed plain-language headline, for example "When you're sure, you're right 80% of the time (nominal 90%)."
- A weekly series (ISO week, student's local time) of count, Brier, bias and Sure accuracy, so the page can show whether over-confidence shrinks over time.

### 4. `GET /api/analytics/mastery`

- Per topic: item count, seen count, mean current recall of seen items, coverage, knowledge (unseen count as zero), band (strong >= 0.90, ok >= 0.75, weak >= 0.60, else at risk), days until the next due item; plus overall figures. Untagged items group by note.

### 5. `GET /api/analytics/misconceptions`

- Every item with at least one solo Sure + wrong in the window, with status (open / recovering / resolved per 08 §4.1), times flagged, first and last flagged dates, the student's wrong answer (from the stored response; returned only to its owner), the correct answer, the citation, next due date, recovery counters, and the `explain` hand-off ids (item id and review id) for the future teaching-bot flow.
- Sorted open first, then most recently flagged. A resolved-count is returned for the "N misconceptions fixed" counter.

### 6. `GET /api/analytics/workload`

- 14 local days: items scheduled per day (overdue folded into day 0) and a projection that chains reviews (every item reviewed on its due day, graded Good, no capacity limit) using the production scheduler on cloned state. Also slots per day from the student's budget, new items available, and whether today is a backlog. Assumptions listed in the response.

### 7. Calibration page (Vaibhav's UI; `apps/web/app/dashboard/calibration`)

- Reached from the home page and from the "done for today" screen with a clear link. Signed-in only.
- The reliability diagram: the diagonal of perfect calibration, one point per bucket at (nominal, actual accuracy) with its interval, point size by count, `low_n` points greyed. Beside it: the headline, the verdict in words, Brier with a one-line explanation, and the over-time series.
- States: loading, error with retry, and `insufficient_data` shown as "Answer N more questions with a confidence to see your curve" with the current count, never an empty chart.
- Plain, non-jargon copy; the nominal values explained in words ("when you press Sure you should be right about 9 times in 10"). Accessible: readable in light and dark themes, not colour-only, with a text alternative or table of the numbers.
- No new design system and no change to existing screens beyond the home-page link. The other panels' UI (mastery heatmap, misconception list, workload chart, forecast panel, overall dashboard layout) is Anurag's lane and is out of scope.

## Acceptance criteria

- **Golden calibration**: the 08 §3.3 example reproduces Brier 0.20375, reliability 0.00475, resolution 0.0429, uncertainty 0.2419, bias +0.025, verdict well calibrated; the decomposition identity holds to 1e-12.
- **Properties**: Brier = reliability - resolution + uncertainty on random data; perfect calibration gives reliability 0; all-correct data gives uncertainty 0; the Wilson interval lies within [0, 1] and contains the observed accuracy.
- **Mastery**: single topic, empty topic, untagged grouping, retired items excluded, coverage arithmetic, band thresholds exact at their boundaries.
- **Misconceptions**: constructed histories give event -> open; event, correct + Think so -> recovering; event, two correct + Sure -> resolved; two events -> times flagged 2.
- **Workload**: the chain projection matches stepping the scheduler by hand for two items; overdue items land on day 0.
- **Exclusions**: duel rows never reach calibration or misconceptions; retired items never appear.
- **Privacy**: no endpoint accepts another user's id; a second user's data never appears; the wrong-answer text is returned only to its owner; unauthenticated and under-18 requests are refused.
- **Synthetic cohort check (V4)**: across the seeded cohort, each student's measured bias correlates with the injected confidence bias (Spearman >= 0.8). The test uses the truth file; if it falls short, report the number rather than loosening it silently.
- **Performance**: with 10,000 card states and 100,000 review rows, each endpoint answers in under 300 ms (run in the existing timing-budget CI step).
- **Contract**: every fixture validates; the real responses parse with the same schemas.
- **Playwright**: signed in as the synthetic demo student the calibration page renders the diagram, headline and verdict; a brand-new user sees the insufficient-data state.
- `npm run check` green.

## Out of scope

Dashboard layout and the mastery, misconception, workload and forecast panels' UI (Anurag), the teaching-bot explanation flow, cohort metrics and any export (evaluation harness), topic tagging, cloze and short-answer filters beyond the `type` parameter (items are MCQ-only today), push notifications, a database migration.

## Next in line (not part of this feature)

Start the evaluation harness (`eval/replay`, metrics, check V1) -> auto-regeneration on note edit -> duels -> cloze and short-answer review screens once Anurag's side lands. If Anurag stays unavailable, the other four panels' UI becomes a candidate pick (a flagged lane change).
