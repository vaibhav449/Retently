**Title:** feat(revision): daily queue ranker, time budget and persisted session

**Base:** `master` · **Compare:** `feat/queue-ranker`

## Summary

`GET /api/review/next` now serves today's persisted review session instead of the Phase 1 "earliest due card" shim. The session is built once per local day from the ranker in `packages/docs/revision-engine/06-queue-ranker.md`. It is the second Phase 3 slice, after VS1 (#23).

- **Pools:**
  - due cards
  - open misconceptions
  - new items, at most 200: newest note first, then reading order
- **Priority:**
  - five features: overdue pressure (capped at 10), exam (0 until exam mode), misconception, topic weakness, coverage
  - weights 1 / 2 / 5 / 1 / 0.5
  - ties broken by stability, then by item id
- **Budget:**
  - slots = budget / average cost per question
  - the cost comes from the student's own answer times, plus 10 s of feedback
  - the plan is trimmed at 115 % of the budget
- **Selection:**
  - new items take at most 25 % of the slots, and only slots that due cards don't need
  - 15 % of the slots are reserved for misconceptions
  - a heavy backlog gets no new items
  - a new student (under 20 reviews) is not capped
  - interleaving avoids two questions from the same note in a row
- **Session:**
  - built once per user and local day, under an advisory lock
  - an empty plan is rebuilt on the next request, so a new student isn't stuck on "Done for today"
  - "Study more" appends to the plan and never repeats a question

## What changed

| Area                           | Change                                                                                                                                                                                                                     |
| ------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `packages/revision/src/queue/` | Pure: `features`, `rank`, `budget`, `select`, `interleave`, `explain`, `planFor`. IO: `load.ts` (flat Prisma queries joined in memory) and `session.ts` (get-or-create, next, extend, view).                               |
| `packages/revision`            | `time.ts` gets local-date helpers; `settings.ts` reads the budget and time zone; `config.ts` holds the queue constants; the `present.ts` shim now goes through the session.                                                |
| `apps/web`                     | `GET /next` reads the session. New `POST /api/review/session` and `POST /api/review/session/extend`. The review screen shows "Done for today" with a "Study more" button, and a why-line based on the question's category. |
| Tests                          | Integration and E2E tests were updated for the session behaviour: an emptied queue now says "Done for today", not "Nothing to review right now".                                                                           |
| Docs                           | `packages/docs/task-distribution.md` and `packages/docs/README.md`.                                                                                                                                                        |

**No schema change, no migration, no contract change, no new dependency.**

## Needs a decision

1. **@Anurag: contract proposal (QD-13), not in this PR.** I'd like to add two optional fields:
   - `reason: { kind, message }` on the `ok` variant of `GET /next`, so the screen can show "why am I seeing this";
   - `backlog: boolean` on the session view.

   Until then, the screen shows a why-line based only on the question's category, and no backlog notice. The server side (`reasonFor()`) is built and tested.

2. **Performance (QA7).** Building a session for 10 000 cards takes about 260–330 ms locally, against a 150 ms target. Prisma 7 maps the rows on the main JS thread, and that alone is about 150 ms of it. The 150 ms assertion runs on CI only; locally the test prints the timing, with a 1 s guard. Raw SQL is the remaining option, and that is a separate decision.

## Testing

- [x] `npm run check` (lint, typecheck, unit tests, Prettier)
- [x] Integration tests, all suites (revision 96/96), on 2026-11-18. CI reruns them.
- [x] The golden ranking test (B C A E F D), 3000-case selection properties, a determinism test, time-zone cutoffs (IST/UTC, exactly at the cutoff), session concurrency, rollover and extend.
- [x] The 4 review E2E tests.
- [ ] Not run: the notes E2E tests, and a manual check on the dev database.

🤖 Generated with [Claude Code](https://claude.com/claude-code)
