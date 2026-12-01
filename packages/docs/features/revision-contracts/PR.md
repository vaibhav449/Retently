# Revision engine contract (C-1, C-2, C-3 proposal, review API with presentation tokens)

**Status: Vaibhav chose to merge this before your review, while you're on leave.** Everything here touches `packages/db` or `packages/contracts`, which normally needs both of us, and part C-3 changes the `Item` shape, which is yours. Please still review it when you're back. The three decisions below are open, and any change to them goes in a new migration, because an applied migration can't be edited.

## Why now

Phase 1 builds `recordReview()` and the review routes on top of this contract. Nothing in `apps/` uses the review contracts yet, so this is the cheapest moment to change them.

Today's review API trusts the client with things the server should own:

| Today                                                                       | What goes wrong                                                                                                                     | This PR                                                                                                                                                  |
| --------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| The answer carries `item_id`, and `review_log.id` is minted on every insert | A double click writes two `review_log` rows and advances `card_state` twice                                                         | The server signs a `presentation_token` when it presents an item. The review id inside it becomes `review_log.id`, so a retried submit hits the same row |
| Any `item_id` passes validation                                             | An answer for an item that was never presented to this user is accepted                                                             | The token ties the answer to the user, item and session it was shown to                                                                                  |
| An MCQ answer is the option's **text**                                      | Fixing a typo in an option orphans every logged answer to it, and "which wrong option attracts confident answers" can't be measured | Options get stable **ids** (C-3), and answers name the id                                                                                                |
| `GET /next` returns `{ item: null }`                                        | "Done for today" and "nothing due" look the same                                                                                    | `state: "ok" \| "done_for_today" \| "nothing_due"`                                                                                                       |
| The answer response has only `correct`, `correct_answer`, `citation`        | No grade, no next due date, no misconception block, no way to grade short answers asynchronously                                    | `ReviewResult`, plus `graded` (200) or `grading` (202)                                                                                                   |

On latency: the field becomes `client_latency_ms`. The server keeps the smaller of it and its own time since presentation, clamped to [0, 600 000] ms. Claiming _less_ time is accepted on purpose, because in solo review it only hurts the student's own schedule. Duels measure latency on the server anyway.

## What changes

### C-1: structured `review_log.response` (`packages/db`)

- `response` goes from TEXT to JSONB: `{ "kind": "mcq", "option_id": … }` or `{ "kind": "text", "text": … }`. The same Zod schema (`reviewResponseSchema`) validates the API body and this column.
- `review_log.id` loses `@default(uuid())`. That default lived in the Prisma client, not the database, so no SQL changes, but `create()` now requires an id. TypeScript enforces that the caller passes the presentation token's review id, or the duel server's.
- New CHECK constraints: grade between 1 and 4, latency ≥ 0, and every solo answer has a confidence (`review_log_solo_has_confidence`). Duel answers may leave confidence null.

### C-2: revision engine tables (mine)

| Table               | Purpose                                                                                                                                                                           |
| ------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `card_state`        | One row per (user, item): the scheduler's state as JSONB, a `due_at` mirror for the queue, and `misconception_until`. It is a cache that can be rebuilt by replaying `review_log` |
| `review_sessions`   | The persisted plan for one user's local day (unique on user + date), so progress survives a closed tab                                                                            |
| `review_pending`    | Short answers waiting for LLM grading in the worker. The row is deleted when the `review_log` row is written                                                                      |
| `revision_settings` | Daily budget (CHECK 300–3600 s, default 900) and time zone (default `Asia/Kolkata`)                                                                                               |

The `users` table does not change. `User` and `Item` only gain Prisma back-relations.

### C-3 (proposal, your shape): stable MCQ option ids

- `items.options` goes from `text[]` to JSONB `[{ "id": uuid, "text": string }]`, plus a new `answer_option_id`. `answer` keeps the correct option's text, and Zod checks that the two agree. Option ids and texts must each be unique.
- This part has its own migration (`20261021150700_mcq_option_ids`) and can be dropped on its own. It keeps existing data: each option gets a fresh id in its current order, and `answer_option_id` is set by matching the answer text. `prisma migrate diff` would have dropped and re-added the column instead, losing the data and failing on a non-empty table.
- Left for later (Phase 3): cloze alternatives (`accepted[]`) and `chunks.position`.

### Review API (`packages/contracts/src/review.ts`)

- `ReviewItemView`: `presentation_token`, `category` (`review` / `misconception` / `new`), and the item with options as `{ id, text }`, shuffled per presentation. It is strict, so a presented item carrying `answer`, `answer_option_id`, `rubric` or `correct` fails validation.
- `ReviewNextResponse`, `ReviewAnswerRequest`, `ReviewResult`, `ReviewAnswerResponse`, `ReviewSessionView`, with fixtures for each.
- `presentation_token` is an opaque string in the contract. Its format is decided server-side in Phase 1, probably a `jose` JWT like the realtime token.

## Decisions I need from you

1. **C-3 shape.** uuid option ids? Keep `answer` next to `answer_option_id`? Options as JSONB?
2. **Deleting items.** Today, deleting a document cascades through sources, chunks and items into **every user's** `review_log` for those items. That is our evaluation data. I kept `ON DELETE CASCADE` on the new tables to match `review_log`. My engine spec prefers `RESTRICT`, so that an item with review history can only be retired. Which do we want?
3. **Opaque token.** Are you OK with `presentation_token` being a plain string in the contract?

## Where I kept today's conventions over my engine spec

- `elapsed_days` stays null on the first review (spec: 0).
- `latency_ms` stays NOT NULL, in `review_pending` too (spec: nullable).
- Timestamps are `TIMESTAMP(3)` like the rest of the schema (spec: `timestamptz`).
- The `misconception_until` index is a full index (spec: partial). Prisma's `partialIndexes` is still a preview feature.
- `review_pending.status` is a Prisma enum (spec: text + CHECK).

## Not in this PR

- `REVOKE UPDATE, DELETE ON review_log`. It needs a separate application database role first.
- The `exams` table and topics on presented items (Phase 3).
- The review routes, the review screen and `recordReview()`.

## How it was checked

- `npm run check`: all tasks pass. Contracts has 36 tests: every fixture matches its schema, leaked fields are rejected, and the old request and response shapes are rejected.
- Migrations on a fresh `pgvector/pgvector:pg18` container (CI's image): applied twice (the second run had nothing pending), then `prisma migrate diff` between the database and `schema.prisma` reported no difference.
- Conversion on rows seeded in the old format: the MCQ options got ids in order, `answer_option_id` pointed at "Mitochondrion", and a text answer became `{"kind":"text","text":"Ribosome"}`.
- The database refused a solo answer without confidence, grade 5, latency −1, a review without an id, a 100-second budget, and a second `card_state` row for the same user and item. It accepted a duel answer without confidence and default settings.

## Commits

1. `feat(db): add revision engine tables and structured review responses` (C-1, C-2)
2. `feat(contracts): propose MCQ option ids and presentation-token review API` (C-3, review API)

🤖 Generated with [Claude Code](https://claude.com/claude-code)
