**Contract change: needs both approvals.** "Generate questions" now runs in the background: the route queues an `ingest.requested` job and answers 202, the worker runs the real `ingestSource()`, and the note page shows the result when `ingest.completed` arrives on `/events`.

## For review

- **Contract** (`packages/contracts`, first commit): additive, `v` stays 1. The job gains optional `run` and `requested_at`. `ingest.completed` gains optional `chunks`, `chunks_pending` and `budget_exhausted`. There is a new `202 { status: "queued" }` schema. The old response schema is kept but `@deprecated`, to delete in a follow-up.
- **Anurag's files** (from #22): `app/api/documents/[id]/questions/route.ts` is now glue around `lib/generate-questions.ts`, and `generate-questions.tsx` now listens for events instead of reading the response. `lib/documents.ts` gains `getNoteForGeneration`, and `getDocument` also selects the source id. `packages/ingest` and `packages/llm` are unchanged.

## How it works

- The route checks the session and the owner (401/404 as before), publishes, waits for the broker's confirm, and answers 202. If there is no confirm within 3 s it answers 503. It cannot call the model: the web no longer depends on `@repo/ingest` or `@repo/llm`.
- The worker publishes follow-up jobs (`run + 1`) while passages are pending, the budget lasts and the last run made progress, up to 10 runs. Then it sends **one** event per click, counting the questions made since `requested_at`.
- Jobs for the same note run one at a time in the worker.
- Failures are handled as before: retries, then `jobs.parked` and `ingest.failed`. A spent budget counts as a success.
- The page shows only this note's events. After 60 s it says the questions will appear in Review. A reload starts idle.

## Before deploying

Add `GOOGLE_GENERATIVE_AI_API_KEY` (and optionally `LLM_DAILY_BUDGET_USD`) to the VM's `.env`. Compose now requires the key for the worker, and refuses to start without it. Deploy web and worker together: the strict schemas would park new jobs on an old worker.

## Testing

- `npm run check` is green.
- All integration suites are green. `apps/worker/src/pipeline.int.test.ts` runs on RabbitMQ and Postgres with a mock model: 3 and 45 passages, the run cap, no progress, a worker killed mid-run (no duplicates), a failing model (3 attempts, then parked and `ingest.failed`), the budget running out, and a PDF or deleted note.
- `apps/web/lib/jobs.int.test.ts` covers a refused broker, a silent broker (2 s timeout), a broker dropping the connection (reconnect), and concurrent first publishes (one connection).
- E2E is 11/11 locally with `--workers=1`. The new `e2e/generate.e2e.mts` fakes the POST and the socket, so CI needs no change.
- Manual smoke on the full dev stack with a real key: click → 202 in 86 ms → 3 questions → one correct `ingest.completed` on the socket. A second click made no model calls.
- Not run by hand: stopping RabbitMQ (covered by the tests above), and the 25-passage and kill-worker runs with a real key (covered by the pipeline tests).

## Known

- On 2026-11-18 Gemini returned 503 "high demand", and each question took about 80 s, so the "taking longer than usual" message showed. That is on Google's side; prefetch and rate tuning is out of scope.
- `items.generate`, `document.changed` and the upload route are still open (task-distribution Phase 2).

🤖 Generated with [Claude Code](https://claude.com/claude-code)
