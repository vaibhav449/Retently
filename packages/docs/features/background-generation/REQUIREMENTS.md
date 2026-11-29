# FEATURE: Background question generation — "Generate questions" goes through the queue (Phase 2 spine)

> Requirements only. Spec: [build-plan.md](../../build-plan.md) §5 and §8 Phase 2, [task-distribution.md](../../task-distribution.md) §4–5 (Vaibhav: worker consumers, publish `ingest.requested`, `ingest.completed` to the browser), and the RabbitMQ project blueprint (Vaibhav's local learning notes). Pick #3 of the feature-picker loop.

## Goal

Make the queue carry real work. Today everything around it is built but nothing flows through it: the web route runs `ingestSource()` inside the HTTP request, nothing publishes `ingest.requested`, the worker calls `ingest-stub.ts` (which creates nothing), and no page listens for `ingest.completed`. After this feature, clicking "Generate questions" returns at once, the worker makes the questions in the background (with retries, a parking lot and no duplicates), and the note page shows the result live over `/events`.

## Background (verified in the code)

- `packages/ingest` `ingestSource(sourceId, deps)` is real and idempotent (per-source advisory lock, chunk retire/revive, one item per chunk, stops cleanly on budget). It runs at most 20 chunks per call and reports `chunksPending`.
- `apps/worker` consumes `ingest.requested` with prefetch 4, 3 attempts with a 10 s retry wait, a parking lot, and publishes `ingest.completed` / `ingest.failed`; but it is wired to `ingestSourceStub` and its own narrower `IngestResult`.
- `apps/realtime` forwards `user.<id>` events to the user's socket; `apps/web/lib/events.ts` has the client (`createEventsClient`) but no page uses it.
- `POST /api/documents/[id]/questions` runs ingestion synchronously and answers with the `GenerateQuestionsResponse` counts. The note page's `generate-questions.tsx` renders those counts.
- `packages/messaging` has `publishJob` (confirm channel) and `connectWithRetry`; the web app has no RabbitMQ connection and no `RABBITMQ_URL`.

## Requirements

### 1. Publishing from the web app

- "Generate questions" publishes one `ingest.requested` job (`source_id`, current `documents.version`) and answers `202` immediately. It does not call the model and does not wait for the worker.
- Ownership is still checked on the server first; someone else's or a missing note is `404`, exactly as today. The client still flushes pending autosave before the request.
- Publishing waits for the broker's confirm. If RabbitMQ is unreachable the route answers `503` with a plain message within a few seconds; it never hangs the request.
- One lazily created, shared connection per web server process, reused across requests and surviving dev hot reloads; reconnects after a drop. `RABBITMQ_URL` is added to the web env schema, `.env.example` and the production compose file.
- Autosave still never triggers generation (Phase 1 rule stays; auto-regeneration on edit is a separate feature).
- Double clicks and several tabs are safe: duplicate jobs are allowed and harmless because ingestion is idempotent and locked per source.

### 2. The worker runs the real thing

- Replace `ingestSourceStub` with `ingestSource()` from `packages/ingest`, with the real LLM deps (model, daily budget, clock). The worker gets the LLM env (`GOOGLE_GENERATIVE_AI_API_KEY`, `LLM_DAILY_BUDGET_USD`) in its env schema, `.env.example` and the compose file. The worker's own `IngestResult` is replaced by (or aligned with) the one exported by `packages/ingest`.
- If the LLM key is missing the worker must fail loudly at start-up, not on the first job.
- Failure behaviour is unchanged and must stay true: model/provider errors are retried with backoff, then the job is parked and the owner receives `ingest.failed`; a deleted source is acknowledged and ignored; a job redelivered after a worker crash creates no duplicate items.
- A run that ends because the owner's daily budget ran out is a **success** (questions made so far are kept), not a failure and not a retry.

### 3. Large notes finish on their own

- A note with more chunks than one run handles (20) must be completed by the worker without the student clicking again: when a run leaves chunks pending, the budget is not exhausted and the run made progress (created at least one item), the worker publishes a follow-up `ingest.requested` for the same source.
- No infinite loops: a run that makes no progress (unusable model replies, nothing created) does not enqueue a follow-up, and there is a hard cap on follow-ups per original click.
- The student gets one final `ingest.completed` for the click, carrying the totals; intermediate runs do not spam the socket (or, if they do, the UI treats them as progress).

### 4. Telling the browser

- `ingest.completed` carries what the page needs: items created, chunks still pending, and whether the budget ran out. These are additive, optional fields on the existing event and on the job if a total must be threaded through follow-ups.
- The note page subscribes through the existing events client and shows: queued -> "Generating questions..." -> "N questions created" / "Today's limit reached; M passages will get questions tomorrow" / failure message from `ingest.failed`. It reuses the wording and plural helpers already in `generate-questions.tsx`.
- If the socket is down or the event never arrives, the page must not spin forever: after a timeout it says generation is taking longer than usual and that questions will appear in Review when ready. Reloading the page must not show a stale "generating".
- Only events for this note's source are shown; events for other sources are ignored.

### 5. Contracts (needs Anurag's approval, jointly owned package)

- `GenerateQuestionsResponse` becomes a queued acknowledgement (`202 { status: "queued" }`); the sync counts move to the completed event. Add the optional fields from §4 to the completed event. Fixtures updated; CI fixture validation stays green.
- Keep the change additive where possible so the old response can be removed in one step. Flag the PR as a contract change.
- No database migration. No new queue (the `ingest` queue and `ingest.requested` binding already exist; `items.generate` stays unused).

## Acceptance criteria

- Integration (real RabbitMQ + Postgres, fake model): publish a job for a note with 3 chunks -> worker creates 3 items -> exactly one `ingest.completed` reaches the owner's `user.<id>` routing key with the right counts.
- Integration: a note with 45 chunks and a fake model ends with 45 items from follow-up jobs, with no click, and the follow-up cap is honoured on a model that never succeeds.
- Integration: kill the worker mid-job and restart; no duplicate items (the Phase 2 exit criterion).
- Integration: the fake model throws -> retried 3 times -> job parked -> owner gets `ingest.failed`.
- Integration: budget exhausted mid-run -> items so far kept, `ingest.completed` with the budget flag, no retry, no follow-up.
- Route tests: unknown/foreign note -> 404; no session -> 401; broker down -> 503 within 5 s; success -> 202 with a job on the queue and no LLM call in the request.
- Worker unit test: start-up fails with a clear message when the LLM key is missing.
- Playwright (or component test with a fake socket): click -> "Generating..." -> event -> result text; timeout message when no event arrives.
- `npm run check` green; docs updated in `packages/docs` (task-distribution Phase 2 checkboxes, worker README).

## Out of scope

Regenerating on every note edit (`document.changed`) and item reconciliation UX, PDF upload and PDF ingestion (Anurag), `items.generate` / `grade.short_answer` jobs, cloze and short-answer generation, per-block citations, the realtime `/collab` server, retry-policy tuning, any new queue.

## Next in line (not part of this feature)

Cloze and short-answer review screens (needs Anurag's `gradeShortAnswer` and item types) -> exam mode -> synthetic students -> analytics and the calibration-curve panel -> auto-regeneration on note change.
