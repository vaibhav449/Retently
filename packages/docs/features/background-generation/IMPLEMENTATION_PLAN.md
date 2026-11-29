# IMPLEMENTATION_PLAN — Background question generation through the queue

> **Feature:** Phase 2 spine, pick #3 of the feature-picker loop · **Owner:** Vaibhav · **Written:** 2026-11-18
> **Base:** `master` @ `6e8e5d7` (VS1 merged, PR #23). New branch `feat/background-generation`, in its own worktree (BG-17). It does not depend on the queue-ranker work in progress on `feat/queue-ranker`.
> **Brief:** [REQUIREMENTS.md](REQUIREMENTS.md) · **Spec:** [build-plan.md](../../build-plan.md) §5 and §8 Phase 2, [task-distribution.md](../../task-distribution.md) §4–5, 10-project-blueprint.md §5–§7, 07-failures-retry-dlq.md, 08-idempotency-ordering.md
> **Shape of the change:**
>
> - The web route publishes a job and answers `202`.
> - The worker runs the real `ingestSource()` and chains follow-up jobs.
> - The note page listens on `/events`.
> - Plus env, compose, tests and docs.
>
> **No migration, no new queue, no new third-party package** (`amqplib`, `ai` and `@ai-sdk/google` are already in the lockfile at pinned versions; only new workspace edges). **The contract change in subtask 1.1 needs Anurag's approval (§13 Q1).**

## How to read this plan

- §1–§7 are the reference; §8 is the work, one subtask at a time; §9 maps each acceptance criterion to its test.
- Every choice in §6 is a **recommendation**. Confirm it at the start of the first subtask that needs it.
- `docs/` (this plan and the brief) is gitignored local notes: edit it, but never stage it. The versioned docs are in `packages/docs/` and `apps/*/README.md`.

---

## 1. Requirements and acceptance

### 1.1 Requirements (IDs follow the brief's sections)

| ID    | Requirement                                                                                                                                                                                                                                    |
| ----- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| BR1.1 | "Generate questions" publishes one `ingest.requested` job (`source_id`, current `documents.version`) and answers `202` immediately: no model call, no waiting for the worker.                                                                  |
| BR1.2 | Ownership is checked on the server first: a missing or foreign note → `404`, exactly as today; no session → `401`. The client still flushes autosave before the request.                                                                       |
| BR1.3 | The publish waits for the broker's confirm. RabbitMQ unreachable → `503` with a plain message within a few seconds (acceptance: < 5 s); the request never hangs.                                                                               |
| BR1.4 | One lazily created connection per web server process, shared across requests, surviving dev hot reloads, and reconnecting after a drop. `RABBITMQ_URL` goes into the web env schema, `.env.example` and the prod compose file.                 |
| BR1.5 | Autosave never triggers generation.                                                                                                                                                                                                            |
| BR1.6 | Double clicks and several tabs are safe: duplicate jobs are allowed and harmless.                                                                                                                                                              |
| BR2.1 | The worker calls the real `ingestSource()` with real LLM deps (model, daily budget, clock). The LLM env goes into the worker env schema, `.env.example` and compose. The worker's own `IngestResult` is replaced by the one in `@repo/ingest`. |
| BR2.2 | A missing LLM key fails the worker at start-up, with a clear message.                                                                                                                                                                          |
| BR2.3 | Failure behaviour is unchanged: model errors are retried, then the job is parked and the owner gets `ingest.failed`; a deleted source is acked and ignored; a redelivered job creates no duplicates.                                           |
| BR2.4 | A run that ends because the budget ran out is a **success**: what was made is kept, with no retry and no follow-up.                                                                                                                            |
| BR3.1 | A note with more than 20 pending chunks finishes on its own. A follow-up `ingest.requested` is published when all of these hold: chunks are still pending, the budget is not exhausted, and the run created ≥ 1 item.                          |
| BR3.2 | No infinite loops: a run that created nothing gets no follow-up, and there is a hard cap on runs per click.                                                                                                                                    |
| BR3.3 | One final `ingest.completed` per click, carrying the totals; intermediate runs stay silent.                                                                                                                                                    |
| BR4.1 | `ingest.completed` carries items created, chunks still pending, and the budget flag, as additive optional fields.                                                                                                                              |
| BR4.2 | The note page subscribes through the events client and shows: "Generating questions…" → "N questions created" / today's-limit text / the `ingest.failed` message. It reuses the wording and `plural`.                                          |
| BR4.3 | No endless spinner: after a timeout the page says generation is taking longer than usual and that questions will appear in Review. A reload never shows a stale "generating".                                                                  |
| BR4.4 | Only events for this note's source are shown.                                                                                                                                                                                                  |
| BR5.1 | `GenerateQuestionsResponse` becomes `202 { status: "queued" }`; the counts move to the event. Fixtures are updated and CI fixture validation stays green; the change is additive where possible and flagged as a contract change.              |
| BR5.2 | No migration, no new queue; `items.generate` stays unused.                                                                                                                                                                                     |

### 1.2 Acceptance criteria

| ID  | Criterion                                                                                                                                                               |
| --- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| BA1 | Integration (RabbitMQ + Postgres + fake model): a 3-chunk note → 3 items → **exactly one** `ingest.completed` on `user.<owner>` with the right counts.                  |
| BA2 | Integration: a 45-chunk note ends with 45 items through follow-ups, with no extra click. The follow-up cap and the no-progress stop both hold.                          |
| BA3 | Integration: kill the worker mid-job and restart it; no duplicate items.                                                                                                |
| BA4 | Integration: the fake model throws → 3 attempts → job parked → owner gets `ingest.failed`.                                                                              |
| BA5 | Integration: the budget runs out mid-run → items kept, `ingest.completed` with `budget_exhausted: true`, no retry, no follow-up.                                        |
| BA6 | Route tests: unknown or foreign note → 404; no session → 401; broker down → 503 in < 5 s; success → 202 with a job on the `ingest` queue and no LLM call.               |
| BA7 | Worker unit test: start-up fails with a clear message when `GOOGLE_GENERATIVE_AI_API_KEY` is missing.                                                                   |
| BA8 | Browser test with a fake socket: click → "Generating questions…" → event → result text; the timeout message when no event comes; events for another source are ignored. |
| BA9 | `npm run check` is green; `packages/docs/task-distribution.md` Phase 2 boxes are ticked; there is an `apps/worker/README.md`.                                           |

### 1.3 Out of scope

- Regenerating on `document.changed`, and the item reconciliation UX.
- PDF upload and ingestion.
- `items.generate` and `grade.short_answer` jobs.
- Cloze and short-answer generation.
- Per-block citations.
- `/collab`.
- Retry-policy tuning, including rate limiting toward Gemini.
- Any new queue.
- Changes to `packages/ingest`, `packages/llm` or `packages/db`.

---

## 2. Where the code is today (verified)

| Area                                                                                                                                                 | Fact                                                                                                                                                                                                                                                                                                                                                                            | Consequence                                                                                                                                 |
| ---------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| [questions/route.ts](../../../../apps/web/app/api/documents/%5Bid%5D/questions/route.ts)                                                             | Calls `ingestSource()` inside the request. Answers `503 llm_not_configured` without a key and `502 llm_failed` on provider errors; an `IngestError` becomes `404`.                                                                                                                                                                                                              | The route body is rewritten. `lib/llm-env.ts` (used only here) and the web's `@repo/ingest`/`@repo/llm` deps go.                            |
| [generate-questions.tsx](../../../../apps/web/app/notes/%5Bid%5D/generate-questions.tsx)                                                             | `idle / working / done / error`. `Summary` uses `chunks`, `items_created`, `items_skipped`, `chunks_pending` and `budget_exhausted`; it says "Click again to continue" when chunks are pending.                                                                                                                                                                                 | The event must carry `chunks` too (for "nothing to ask about yet"); `items_skipped` can be replaced by `chunks − chunks_pending`.           |
| Note page ([page.tsx](../../../../apps/web/app/notes/%5Bid%5D/page.tsx), [note-editor.tsx](../../../../apps/web/app/notes/%5Bid%5D/note-editor.tsx)) | `getDocument` selects no source id; `GenerateQuestions` gets only `documentId`.                                                                                                                                                                                                                                                                                                 | The events carry `source_id`, so the page must pass the source id down.                                                                     |
| Ownership ([task-distribution §3](../../task-distribution.md))                                                                                       | The documents API and the editor are **Anurag's**; the route and button came in his PR #22 (`1f62d0b`). `apps/worker` and `/events` are Vaibhav's. `packages/contracts`, `docker-compose.yml` and CI need both approvals.                                                                                                                                                       | §13 Q2: Anurag reviews the route and component change.                                                                                      |
| [worker index.ts](../../../../apps/worker/src/index.ts)                                                                                              | Wires `ingestSourceStub`; prefetch 4, `maxAttempts` 3; crashes on purpose when the connection or channel closes; graceful stop.                                                                                                                                                                                                                                                 | The wiring moves into a testable `app.ts` (BG-10).                                                                                          |
| [consumers/ingest.ts](../../../../apps/worker/src/consumers/ingest.ts)                                                                               | Its own `IngestResult` lacks `chunksPending`. `handle` publishes `{source_id, items_created}`. **It does not handle `IngestError`**: if a source is deleted between `ownerOf` and the run, the job is retried 3×, parked and reported as `ingest.failed`; a non-note source does the same.                                                                                      | It maps `IngestError` (BG-9).                                                                                                               |
| [worker env.ts](../../../../apps/worker/src/env.ts) / [package.json](../../../../apps/worker/package.json)                                           | No LLM vars. tsup bundles `@repo/*` and keeps `dependencies` external; `ai` and `@ai-sdk/google` are **not** worker dependencies.                                                                                                                                                                                                                                               | Without adding them, the Docker image would crash at runtime on `import "ai"` (BG-11).                                                      |
| Worker tests                                                                                                                                         | The unit and int tests use a fake `ingestSource`. The int config sets up only a RabbitMQ vhost (`@repo/messaging/testing`), with no Postgres.                                                                                                                                                                                                                                   | A DB global setup is added (BG-12); the fakes gain `chunksPending`.                                                                         |
| [`ingestSource`](../../../ingest/src/ingest.ts)                                                                                                      | Calls the model **one chunk at a time**, at most 20 per run. Its advisory lock covers only the chunk sync, so two concurrent runs on one source both pay for the same chunks (`saveItem` still keeps one item per chunk). Throws `IngestError("source_not_found" \| "unsupported_source")`. Catches `BudgetExceededError` and `NoObjectGeneratedError`; other errors propagate. | Duplicate jobs are data-safe, not cost-safe, hence the per-source serialization (BG-9). A 20-chunk run takes about 40–100 s against Gemini. |
| `@repo/llm`                                                                                                                                          | `generateText` keeps the AI SDK's default `maxRetries: 2` (exponential) for retryable provider errors; `defaultModel` reads the key when called.                                                                                                                                                                                                                                | "Retried with backoff" already holds: SDK retries per call, then 3 job attempts 10 s apart.                                                 |
| [contracts/jobs.ts](../../../contracts/src/jobs.ts)                                                                                                  | The job is a `strictObject` `{type, v: 1, source_id, version}`; the completed payload is a `strictObject` `{source_id, items_created}`. [document.ts](../../../contracts/src/document.ts) has `generateQuestionsResponseSchema` (strict, no fixture).                                                                                                                           | Additive optional fields. Strict schemas mean web and worker must ship together (§11).                                                      |
| [messaging](../../../messaging/src)                                                                                                                  | `publishJob` waits for the confirm and sets `x-attempt: 1`. `connectWithRetry` makes 10 attempts with backoff (too slow inside a request). Retry is one fixed 10 s waiting room. `x-delivery-limit` is 5: a crash loop goes straight to `jobs.parked` **without** `onGaveUp`. `assertTopology` is idempotent.                                                                   | The web uses a single attempt with a timeout (BG-5). The crash-loop case gets no `ingest.failed` (unchanged, E14).                          |
| [realtime events.ts](../../../../apps/realtime/src/events.ts)                                                                                        | Forwards any valid envelope on `user.#` to that user's sockets; events are not persisted.                                                                                                                                                                                                                                                                                       | No change.                                                                                                                                  |
| [lib/events.ts](../../../../apps/web/lib/events.ts)                                                                                                  | `subscribe(type, handler)`: one shared socket per tab, opened by the first subscriber, reconnects with backoff. It validates events with the **strict** contract schemas, so an unknown field drops the event.                                                                                                                                                                  | No change; the page is its first user.                                                                                                      |
| Web runtime                                                                                                                                          | No `amqplib` or `@repo/messaging`. `amqplib` is not on Next's default server-external list. There is no `vitest.config` (a `*.int.test.ts` would run in `npm test`) and no route test exists. `apps/web/.env.local` has `NEXT_PUBLIC_REALTIME_URL` but no `RABBITMQ_URL`.                                                                                                       | BG-7, BG-8.                                                                                                                                 |
| [compose.prod.yml](../../../../deploy/compose.prod.yml), [deploy/.env.example](../../../../deploy/.env.example)                                      | The web gets neither `RABBITMQ_URL` nor the Gemini key, so **production "Generate questions" answers 503 today**. The worker gets no LLM vars. The VM's `.env` is written by hand.                                                                                                                                                                                              | Adding a required `${…:?}` var fails the next deploy until it is set on the VM (§11).                                                       |
| [ci.yml](../../../../.github/workflows/ci.yml)                                                                                                       | The integration job has Postgres and RabbitMQ; the e2e job has Postgres only (no RabbitMQ, realtime or worker).                                                                                                                                                                                                                                                                 | The browser test fakes the route and the socket (BG-14).                                                                                    |
| Docs                                                                                                                                                 | There is no `apps/worker/README.md`. The task-distribution Phase 2 boxes are unticked; the §4 seams table still says "Called directly from the Generate questions route (Phase 1)".                                                                                                                                                                                             | Subtask 4.2.                                                                                                                                |

---

## 3. Architecture and data flow

### 3.1 The happy path

```
Browser (note page)                    apps/web                      RabbitMQ                    apps/worker                         apps/realtime
 │ mount: subscribe(ingest.completed|failed) ──────────────── /events socket (token) ─────────────────────────────────────────────▶ │
 │ click → flush() autosave                                                                                                          │
 │ POST /api/documents/:id/questions ─▶ session? → 401                                                                               │
 │                                     owner's {sourceId, version}? → 404                                                            │
 │                                     publishJob(ingest.requested,  ──▶ jobs ─"ingest.requested"─▶ ingest (quorum)                  │
 │                                       run 1, requested_at = now)        (confirm ≤ 3 s, else 503)                                 │
 │ ◀── 202 {status:"queued"}                                                                                                         │
 │ "Generating questions…" (timer 60 s)                                     ─▶ handle(job), serialized per source                    │
 │                                                                            ownerOf → null? ack, done                              │
 │                                                                            ingestSource(sourceId, real deps) ─▶ Gemini × ≤ 20     │
 │                                                                            nextStep(job, result):                                 │
 │                                                                              follow_up → publishJob(run + 1) ─▶ ingest (loop)     │
 │                                                                              complete  → count items since requested_at           │
 │                                                                                        → publishEvent(user.<owner>) ─▶ events ───▶│
 │ ◀────────────────────────────────────────────────────────────────────────────────────────────── ingest.completed {totals} ────────│
 │ source_id matches? → "Made N new questions." / limit text / pending text                                                          │
```

### 3.2 Follow-up chain (one click)

```
run 1 (from web)  ─ pending>0, created≥1, !budget, run<10 ─▶ publish run 2 ─▶ … ─▶ run k: pending=0 | budget | created=0 | run=10
                                                                                       └─▶ ONE ingest.completed (totals since requested_at)
```

- `nextStep` is a pure function; a follow-up is published (and confirmed) **before** the job is acked.
- A crash between the two duplicates the chain; this is harmless (E9).
- Retries reuse the same message body, so `run` and `requested_at` survive a retry.

### 3.3 Failure paths

| What happens                                                                            | Worker outcome                                                                                                                      | Browser sees                                                                   |
| --------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------ |
| Source deleted before the job runs (`ownerOf` → null) or during it (`source_not_found`) | ack, log, no event                                                                                                                  | nothing; the slow message after 60 s (the note is gone anyway)                 |
| Not a note (`unsupported_source`)                                                       | `PermanentError` → parked at once → `ingest.failed`                                                                                 | failure message                                                                |
| Provider or DB error                                                                    | the SDK's own retries, then a job retry 10 s later (attempt 2, 3) → parked → `ingest.failed`. Items made before the error are kept. | the failure message after about 20 s or more                                   |
| Budget exhausted                                                                        | success: final event with `budget_exhausted: true`                                                                                  | "Today's limit is reached; M passages will get questions tomorrow."            |
| Broker down at click                                                                    | none                                                                                                                                | the 503 message: "Couldn't start generating questions. Try again in a moment." |
| Realtime or socket down                                                                 | event lost (not persisted)                                                                                                          | the slow message; questions still appear in Review                             |
| Worker down                                                                             | job waits in the durable queue                                                                                                      | the slow message; generation happens when the worker returns                   |

---

## 4. Data models and interfaces

### 4.1 Tables (no migration)

- The worker reads `sources`, `documents`, `chunks`, `items`, `llm_usage` and `revision_settings` through `ingestSource()`.
- The final count is `items` joined to `chunks` (`created_at >= requested_at`, `retired_at IS NULL`, `chunk.source_id`).
- The web reads `documents` (id, owner, version) and `sources.id`.

### 4.2 Contract changes (`packages/contracts`, subtask 1.1, **needs both approvals**)

```ts
// jobs.ts: additive, v stays 1
export const ingestRequestedJobSchema = z.strictObject({
  type: z.literal("ingest.requested"),
  v: z.literal(1),
  source_id: z.uuid(),
  version: z.number().int().nonnegative(),
  /** Which run of one click this is: absent or 1 for the click, 2+ for the worker's follow-ups. */
  run: z.number().int().min(1).optional(),
  /** When the student clicked. The final event counts the questions made since then. */
  requested_at: z.iso.datetime().optional(),
});

export const ingestCompletedEventSchema = wsEnvelopeSchema.extend({
  type: z.literal("ingest.completed"),
  payload: z.strictObject({
    source_id: z.uuid(),
    /** New questions since the click, across every run of it. */
    items_created: z.number().int().nonnegative(),
    /** Passages in the note long enough to ask about. */
    chunks: z.number().int().nonnegative().optional(),
    /** Passages still without a question when the work stopped. */
    chunks_pending: z.number().int().nonnegative().optional(),
    /** The owner's daily LLM budget ran out. */
    budget_exhausted: z.boolean().optional(),
  }),
});

// document.ts
/** 202 from POST /api/documents/:id/questions: the job is on the queue; results come as ingest.completed. */
export const generateQuestionsQueuedResponseSchema = z.strictObject({ status: z.literal("queued") });
/** @deprecated The synchronous Phase 1 answer. Unused since background generation; delete in the follow-up PR. */
export const generateQuestionsResponseSchema = /* unchanged */;
```

**Fixtures:**

- Add `generateQuestionsQueuedFixture`, and `ingestFollowUpJobFixture` (`run: 2`, `requested_at`).
- `ingestCompletedEventFixture` gains the three optional fields.
- New `fixtures.test.ts` rows; new `jobs.test.ts` cases:
  - The old minimal job and event still parse.
  - `run: 0` is rejected.
  - A bad `requested_at` is rejected.
  - `content_md` is still rejected.

### 4.3 Worker

```ts
// apps/worker/src/env.ts
RABBITMQ_URL, DATABASE_URL, HEALTH_PORT,                          // as today
GOOGLE_GENERATIVE_AI_API_KEY: z.string({ error: "GOOGLE_GENERATIVE_AI_API_KEY is required: the worker generates questions with Gemini" }).min(1, …),
LLM_DAILY_BUDGET_USD: z.coerce.number().positive().default(0.5),

// apps/worker/src/consumers/ingest.ts
import type { IngestResult } from "@repo/ingest";                 // the worker's own type is deleted
export const MAX_RUNS_PER_CLICK = 10;                             // 200 chunks; the $0.50 budget is about 190 calls a day

export interface IngestDeps {
  ownerOf(sourceId: string): Promise<string | null>;
  /** ingestSource() with the real deps; throws IngestError for a missing or unsupported source. */
  ingestSource(sourceId: string): Promise<IngestResult>;
  /** Live items of the source created at or after `since`. */
  itemsCreatedSince(sourceId: string, since: Date): Promise<number>;
  publishJob(job: IngestRequestedJob): Promise<void>;             // follow-ups
  publishEvent(userId: string, event: UserEvent): Promise<void>;
  maxRuns?: number;                                               // default MAX_RUNS_PER_CLICK
}

/** Pure: what to do after one run. */
export type NextStep =
  | { kind: "follow_up"; job: IngestRequestedJob }                // same source_id/version/requested_at, run + 1
  | { kind: "complete" };
export function nextStep(job: IngestRequestedJob, result: IngestResult, maxRuns: number): NextStep;
// follow_up iff chunksPending > 0 && !budgetExhausted && itemsCreated > 0 && (job.run ?? 1) < maxRuns

export function ingestHandlers(deps: IngestDeps): {
  handle(job: IngestRequestedJob): Promise<void>;   // serialized per source_id inside this instance
  onGaveUp(job: IngestRequestedJob): Promise<void>; // unchanged: ingest.failed with INGEST_FAILED_MESSAGE
};
// handle(): ownerOf null → return | ingestSource: IngestError source_not_found → return,
//           unsupported_source → throw new PermanentError(message) | follow_up → publishJob, return |
//           complete → items = requested_at ? itemsCreatedSince(...) : result.itemsCreated → publishEvent

// apps/worker/src/app.ts: the production wiring, also used by the integration tests
export interface WorkerDeps {
  channel: ConfirmChannel; db: Database;
  llm: { model: (feature: LlmFeature) => Model; dailyBudgetUsd: number; clock: Clock };
  maxRuns?: number; maxChunksPerRun?: number;                    // tests shrink these
}
export function startIngestWorker(deps: WorkerDeps): Promise<Consumer>;   // prefetch 4, maxAttempts 3
```

### 4.4 Web

```ts
// apps/web/lib/env.ts: a second lazy getter, like getLlmEnv's reasoning (a missing broker URL turns off generation, not the app)
export function getJobsEnv(): { RABBITMQ_URL: string }; // z.url({ protocol: /^amqps?$/ })

// apps/web/lib/jobs.ts (server only)
export const CONNECT_TIMEOUT_MS = 2_000;
/** Opens (once per process, kept on globalThis) a confirm channel, asserts the topology, publishes and waits for the confirm. Rejects on any failure; resets the cached channel on close, error or connect failure. */
export function publishIngestJob(job: IngestRequestedJob): Promise<void>;

// apps/web/lib/generate-questions.ts: the route's logic, testable without Next
export const PUBLISH_DEADLINE_MS = 3_000;
export interface RequestQuestionsDeps {
  userId: string | null;
  findNote(
    userId: string,
    documentId: string,
  ): Promise<{ sourceId: string; version: number } | null>;
  publish(job: IngestRequestedJob): Promise<void>;
  now(): Date;
}
export type RequestQuestionsResult =
  | { status: 202; body: GenerateQuestionsQueuedResponse }
  | { status: 401; body: { error: string } }
  | { status: 404; body: { error: "not_found"; message: string } }
  | { status: 503; body: { error: "queue_unavailable"; message: string } };
export function requestQuestions(
  documentId: string,
  deps: RequestQuestionsDeps,
): Promise<RequestQuestionsResult>;
// The job is { type, v: 1, source_id, version, run: 1, requested_at: now().toISOString() }; publish is raced against PUBLISH_DEADLINE_MS.

// apps/web/lib/documents.ts: getDocumentSourceId stays; new
export function getNoteForGeneration(
  db,
  userId,
  documentId,
): Promise<{ sourceId: string; version: number } | null>;
// getDocument also selects source { id }
```

### 4.5 Note page state (pure, `generate-questions-state.ts`)

```ts
export const SLOW_AFTER_MS = 60_000;
type State =
  | { status: "idle" }
  | { status: "saving" } // flush() in flight
  | { status: "queued" } // 202 received; timer running
  | { status: "slow" } // timer fired; still listening, button enabled again
  | { status: "done"; result: CompletedPayload }
  | { status: "failed"; message: string } // from ingest.failed
  | { status: "error"; message: string }; // flush failed, 503, network
type Action =
  | { type: "click" }
  | { type: "flush_failed" }
  | { type: "accepted" }
  | { type: "request_failed"; status: number }
  | { type: "timeout" }
  | { type: "completed"; payload: CompletedPayload }
  | { type: "failed"; message: string };
export function reduce(state: State, action: Action): State;
// completed/failed are honoured only in queued|slow (ignored otherwise); timeout only in queued.
```

| State           | Button                            | Text                                                                                                                                                                                                                                                                                                                                       |
| --------------- | --------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| saving / queued | disabled, "Generating questions…" | —                                                                                                                                                                                                                                                                                                                                          |
| slow            | enabled, "Generate questions"     | "This is taking longer than usual. Your questions will appear in Review when they're ready."                                                                                                                                                                                                                                               |
| done            | enabled                           | today's `Summary` wording:<br>• `chunks === 0` → "Write a few more sentences first…"<br>• otherwise "Made N new questions." / "No new questions: this note hasn't changed."<br>• a "Review them" link when `chunks − chunks_pending > 0`<br>• pending → the limit text, or "M passages still without a question. Click again to continue." |
| failed          | enabled                           | the event's `error`                                                                                                                                                                                                                                                                                                                        |
| error           | enabled                           | flush: "Save the note first, then try again." · 503: "Couldn't start generating questions. Try again in a moment." · other: "Couldn't generate questions. Try again."                                                                                                                                                                      |

- If the optional fields are absent (an older worker), `done` falls back to the `items_created` sentence only.

### 4.6 Env and deploy

| File                       | Change                                                                                                                                                                                                                                                 |
| -------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `.env.example` (root)      | The LLM comment says "read by apps/worker". `RABBITMQ_URL` is noted as read by worker, realtime **and web**. A note that `apps/web/.env.local` needs `RABBITMQ_URL` too.                                                                               |
| `deploy/.env.example`      | `GOOGLE_GENERATIVE_AI_API_KEY=`, `LLM_DAILY_BUDGET_USD=0.50`.                                                                                                                                                                                          |
| `deploy/compose.prod.yml`  | **web:** `RABBITMQ_URL`, with **no** `depends_on: rabbitmq` (the site must start without the broker).<br>**worker:** `GOOGLE_GENERATIVE_AI_API_KEY: ${GOOGLE_GENERATIVE_AI_API_KEY:?set …}` and `LLM_DAILY_BUDGET_USD: ${LLM_DAILY_BUDGET_USD:-0.50}`. |
| `apps/web/next.config.ts`  | `serverExternalPackages: ["amqplib"]`.                                                                                                                                                                                                                 |
| `apps/web/package.json`    | **+** `@repo/messaging`, `amqplib@2.2.0`<br>**−** `@repo/ingest`, `@repo/llm`<br>**+** a `test:integration` script                                                                                                                                     |
| `apps/worker/package.json` | **dependencies +** `ai@7.0.146`, `@ai-sdk/google@4.0.101` (runtime externals)<br>**devDependencies +** `@repo/ingest`, `@repo/llm` (bundled by tsup)                                                                                                   |

---

## 5. Files

```
packages/contracts/src/
  jobs.ts                     M  run, requested_at; completed payload + chunks, chunks_pending, budget_exhausted
  document.ts                 M  generateQuestionsQueuedResponseSchema; old schema @deprecated
  fixtures/index.ts           M  new and updated fixtures
  fixtures.test.ts, jobs.test.ts  M
apps/worker/
  package.json                M  deps (4.6)
  README.md                   A  what it consumes, env, run, retries, follow-ups, tests
  src/env.ts, src/env.test.ts M/A  LLM env; BA7
  src/app.ts                  A  startIngestWorker (the wiring)
  src/index.ts                M  env, connections, health, shutdown; calls startIngestWorker with defaultModel
  src/ingest-stub.ts          D
  src/consumers/ingest.ts     M  nextStep, follow-ups, IngestError mapping, per-source serialization, totals
  src/consumers/ingest.test.ts      M  unit: nextStep table, handler with fakes, serialization
  src/consumers/ingest.int.test.ts  M  fakes gain chunksPending; event payload shape
  src/pipeline.int.test.ts    A  RabbitMQ + Postgres + MockLanguageModelV4: BA1–BA5
  src/test/database.ts        A  throwaway DB per run (the per-package pattern)
  vitest.integration.config.ts M  globalSetup: vhost + database
apps/web/
  package.json, next.config.ts M
  vitest.config.ts            A  unit only (excludes *.int.test.ts)
  vitest.integration.config.ts A  vhost global setup
  lib/env.ts                  M  getJobsEnv
  lib/llm-env.ts              D
  lib/jobs.ts, lib/jobs.int.test.ts  A  shared publisher; BA6 (job on queue, broker down, reconnect)
  lib/generate-questions.ts, .test.ts  A  requestQuestions; BA6 (401, 404, 503 deadline, 202)
  lib/documents.ts            M  getNoteForGeneration; getDocument + source id
  app/api/documents/[id]/questions/route.ts  M  glue only
  app/notes/[id]/page.tsx, note-editor.tsx   M  sourceId prop
  app/notes/[id]/generate-questions.tsx      M  202 + events + timer
  app/notes/[id]/generate-questions-state.ts, .test.ts  A  reducer
  e2e/generate.e2e.mts        A  BA8 (routed WebSocket + routed POST + page.clock)
deploy/compose.prod.yml, deploy/.env.example, .env.example  M
packages/docs/task-distribution.md  M  Phase 2 boxes, §4 seams row
```

---

## 6. Design decisions (recommended)

| ID    | Decision                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| ----- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| BG-1  | **Totals by `requested_at`, counted in the DB at the end**, instead of threading a running total through follow-ups.<br>• Why: a run that throws after making 6 questions is retried, and a running total would lose those 6; so would a redelivery after a crash. The DB count is right in both cases and costs one indexed count per click.<br>• Cost: it assumes the web and worker clocks agree, which they do on one VM.<br>• Fallback when `requested_at` is absent: the last run's own `itemsCreated`.                                                                                                             |
| BG-2  | Job fields `run` and `requested_at` go **in the JSON body**, not as AMQP headers.<br>• Why: the body is validated, has a fixture, and survives `retryLater` unchanged. `retryLater` rewrites headers to only `x-attempt`, so header fields would be lost on retry.<br>• Headers are the fallback if Anurag rejects the body fields; that needs `retryLater` to copy headers and `handle` to receive them.<br>• Cap: `MAX_RUNS_PER_CLICK = 10`.                                                                                                                                                                            |
| BG-3  | **Final event only**: no intermediate events and no new event type. The UI's timeout switches to "slow" but keeps listening, so a long note's late final event still lands.                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| BG-4  | Add `generateQuestionsQueuedResponseSchema`, and keep the old response schema exported and `@deprecated`, unused, to delete in one follow-up PR. This matches the brief's "removed in one step".                                                                                                                                                                                                                                                                                                                                                                                                                          |
| BG-5  | The web publisher is a **hand-rolled lazy singleton on `globalThis`**: one connection plus one confirm channel, `assertTopology` once, `connect(url, { timeout: 2 s, clientProperties.connection_name: "web jobs" })`.<br>• On `close`/`error` or a failed connect, the cache is cleared so the next request reconnects.<br>• No `connectWithRetry` (it can wait for minutes) and no amqplib `recovery` (publish semantics while disconnected are unclear).<br>• The route races publish against **3 s** → 503 `queue_unavailable`. If the confirm arrives later anyway, the job exists; a second click is harmless (E7). |
| BG-6  | `RABBITMQ_URL` goes in a **separate lazy getter** (`getJobsEnv`), not the required `serverEnvSchema`. Then the e2e CI job and pages that never publish keep working without it, and a missing URL gives a 503 plus a clear log line. Production cannot forget it: compose uses `${…:?}`.                                                                                                                                                                                                                                                                                                                                  |
| BG-7  | The route logic lives in `lib/generate-questions.ts` (`requestQuestions`), with relative imports, so Vitest can test 401/404/503/202 without Next; the route is glue. `apps/web/vitest.config.ts` excludes `*.int.test.ts`; a new `vitest.integration.config.ts` uses `@repo/messaging/testing`.                                                                                                                                                                                                                                                                                                                          |
| BG-8  | The web stops importing `@repo/ingest` and `@repo/llm` (remove the deps, delete `lib/llm-env.ts`), so "no LLM call in the request" holds by construction. `serverExternalPackages: ["amqplib"]` keeps `amqplib` a plain Node `require`, traced into the standalone build.                                                                                                                                                                                                                                                                                                                                                 |
| BG-9  | The worker handler does four things:<br>• It imports `IngestResult` from `@repo/ingest`.<br>• It maps `IngestError`: `source_not_found` → ack, `unsupported_source` → `PermanentError`.<br>• It decides the next step with a pure `nextStep()`.<br>• It **serializes jobs per `source_id` inside one handler instance**: a promise chain per key, about 20 lines, no dependency. With prefetch 4, a double click or a click meeting a follow-up would otherwise pay Gemini twice for the same chunks. Across several workers it is still data-safe.                                                                       |
| BG-10 | The wiring moves into `apps/worker/src/app.ts` (`startIngestWorker`), so the integration tests run the production wiring with `MockLanguageModelV4`. `index.ts` keeps env, connection, crash-on-close, health and shutdown.                                                                                                                                                                                                                                                                                                                                                                                               |
| BG-11 | Worker env: the key is **required**, with an error message naming it, and `loadEnv()` runs before any connection. `LLM_DAILY_BUDGET_USD` defaults to 0.5, as on the web. The clock is an inline `{ now: () => new Date() }` (no `@repo/revision` dependency). `ai` and `@ai-sdk/google` become runtime `dependencies`, or the image breaks.                                                                                                                                                                                                                                                                               |
| BG-12 | Copy the per-package `src/test/database.ts` pattern into the worker (ingest, llm and revision each have one), rather than adding a testing export to the jointly owned `@repo/db`.                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| BG-13 | UI:<br>• The source id comes from the server page.<br>• It **subscribes on mount**, not on click, so a no-op run that finishes in milliseconds can't beat the socket.<br>• A pure reducer; `SLOW_AFTER_MS = 60 s` (a 20-chunk run is about 40–100 s).<br>• Events are honoured only while waiting (`queued`/`slow`), so a reload or a second tab never shows a stale or foreign result.<br>• State is not persisted, so a reload always starts `idle`.                                                                                                                                                                    |
| BG-14 | The browser test uses Playwright, faking the network instead of running the stack:<br>• `page.route` answers the POST with 202.<br>• `page.routeWebSocket(/\/events/)` plays realtime.<br>• `page.clock` covers the timeout.<br>The real `/api/realtime-token` is used. No CI change; the real route is covered by BA6 tests and the manual smoke in 4.2.                                                                                                                                                                                                                                                                 |
| BG-15 | Compose: the web gets `RABBITMQ_URL` without `depends_on: rabbitmq`. The worker requires the key with `:?` (a loud failure at deploy is better than parked jobs). The web no longer needs the key.                                                                                                                                                                                                                                                                                                                                                                                                                        |
| BG-16 | Retry policy unchanged: the AI SDK's 2 internal retries per call, then 3 job attempts 10 s apart, then parked. This is the brief's "retried with backoff"; tuning is out of scope.                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| BG-17 | Work in a **separate worktree** (`git worktree add ../notes-bg -b feat/background-generation master`). The main checkout holds uncommitted queue-ranker work. Copy the gitignored `.env` and `apps/web/.env.local` into it, and run one dev server at a time (ports 3000/4100/4001).                                                                                                                                                                                                                                                                                                                                      |
| BG-18 | A chain that is parked after earlier runs succeeded still sends today's `ingest.failed` message, as the brief asks for unchanged failure behaviour. The questions already made stay and show up in Review.                                                                                                                                                                                                                                                                                                                                                                                                                |

---

## 7. Edge cases

| #   | Case                                                                  | Behaviour                                                                                                                                                                  |
| --- | --------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| E1  | Empty or very short note                                              | 202; the worker reports `chunks: 0` → "Write a few more sentences first…"                                                                                                  |
| E2  | Unchanged note, clicked again                                         | A no-op run, no model call; the event arrives in milliseconds (hence subscribe on mount) → "No new questions: this note hasn't changed."                                   |
| E3  | Double click                                                          | The button is disabled from `saving` to `queued`/`slow`.                                                                                                                   |
| E4  | Two tabs on the same note, both click                                 | Two jobs; serialized in the worker; the second finds nothing new. Both tabs take the first matching final event and ignore the second.                                     |
| E5  | Tab B idle while tab A's job finishes                                 | B ignores the event (not waiting).                                                                                                                                         |
| E6  | Another note's event on the same socket                               | Filtered by `source_id`.                                                                                                                                                   |
| E7  | The publish deadline fires but the confirm comes later                | The user sees 503 while the job runs; the next click is a harmless duplicate.                                                                                              |
| E8  | Broker restarts while the web is idle                                 | The `close` event clears the cache; the next click reconnects (the first click during the outage is a 503).                                                                |
| E9  | Worker crashes after publishing a follow-up but before the ack        | The job is redelivered → two chains. Data is safe (one item per chunk); the per-source serialization keeps spend single on one worker; the UI takes the first final event. |
| E10 | Worker crashes mid-run                                                | The unacked job is redelivered; `saveItem` and the chunk sync prevent duplicates; the totals stay right (BG-1).                                                            |
| E11 | Note edited between click and run                                     | The worker reads the current `content_md` (claim check); `version` is informational. Retired chunks' items are excluded from the count.                                    |
| E12 | Note deleted after the click                                          | `ownerOf` null, or `source_not_found` → ack, no event; the page is gone anyway.                                                                                            |
| E13 | Model returns unusable JSON for every chunk                           | `itemsCreated: 0` → no follow-up → final event with `chunks_pending` → "Click again to continue."                                                                          |
| E14 | Crash loop past the queue's delivery limit (5)                        | RabbitMQ dead-letters the job to `jobs.parked` without `onGaveUp` → no `ingest.failed` (unchanged; the UI shows the slow message).                                         |
| E15 | Budget already spent before the click                                 | The first call is refused → `budget_exhausted`, 0 created → limit text.                                                                                                    |
| E16 | Cap reached (run 10) with chunks still pending                        | Final event with pending → "Click again to continue" (a new click starts a new chain).                                                                                     |
| E17 | Two chains interleave (E4, E9)                                        | `items_created` counts everything made since that click's `requested_at`, possibly including the other chain's work. Cosmetic.                                             |
| E18 | Socket down (realtime restarting, signed-out token)                   | The slow message after 60 s; the client reconnects in the background, and a late event still lands while the page is open.                                                 |
| E19 | Old worker meets a new job (`run` or `requested_at`) during a deploy  | Its strict schema rejects the job → parked as invalid. Web and worker deploy together (§11).                                                                               |
| E20 | A note without a `sources` row (not created through `createDocument`) | The route answers 404 as today; the page disables the button when `sourceId` is null.                                                                                      |
| E21 | Gemini rate limit (429) with 4 jobs in flight                         | The SDK retries, then the job retries; it may park. Tuning is out of scope (§10 R2).                                                                                       |
| E22 | Worker stopped (SIGTERM) mid-run                                      | `consumer.stop()` waits for in-flight runs (up to the 20 calls); Docker's stop timeout may kill it first → redelivery (E10).                                               |

---

## 8. Roadmap

Each subtask: Step A explains it and gives a recommendation → wait for approval → Step C writes the code, then you verify and decide whether to commit.

### Phase 0: Baseline

**0.1 Worktree and baseline**

- Steps:
  - Create the worktree (BG-17) and run `npm install`.
  - Copy `.env` and `apps/web/.env.local`, and add `RABBITMQ_URL` to `.env.local`.
  - Run `npm run infra:up`.
- Verify:
  - `npm run check` is green.
  - `npm run test:integration` is green for worker, ingest and realtime.
  - Record any pre-existing failures.
- Depends on: nothing.

### Phase 1: Contract (gated)

**1.1 Contract change** (§4.2)

- Steps:
  - Add the job fields, the event fields and the queued schema.
  - Deprecate the old response schema.
  - Update the fixtures and the tests.
- Verify: the `packages/contracts` tests pass, including old-shape compatibility; typecheck of all workspaces passes.
- Gate: the PR is flagged as a contract change; Anurag approves before merge. Building on it locally is fine.
- Depends on: 0.1.

### Phase 2: Worker

**2.1 Env and dependencies** (BG-11)

- Steps:
  - Update the worker env schema.
  - Add `ai` and `@ai-sdk/google` as dependencies and `@repo/ingest` and `@repo/llm` as devDependencies.
  - Add `env.test.ts`: a missing or empty key fails with the key's name in the message; the budget defaults to 0.5.
- Verify: BA7 passes; `npm install` leaves the lockfile with workspace edges only.
- Depends on: 0.1.

**2.2 Handler** (BG-9, BG-1)

- Steps:
  - Delete the worker's `IngestResult` and use the one from `@repo/ingest`.
  - Map `IngestError`.
  - Add `nextStep()`, follow-up publishing, the final event with totals, and per-source serialization.
  - Update `ingest.test.ts`:
    - a `nextStep` table: budget, no progress, cap, none pending, follow-up fields;
    - deleted source; unsupported → `PermanentError`;
    - two jobs for one source run one after the other, while different sources run in parallel;
    - `requested_at` → `itemsCreatedSince`, falling back to `itemsCreated` without it.
  - Update the fakes in `ingest.int.test.ts`.
- Verify: unit tests pass; the worker int tests are green.
- Depends on: 1.1, 2.1.

**2.3 Wiring** (BG-10)

- Steps:
  - Add `src/app.ts` with `startIngestWorker`.
  - In `index.ts`, use the real `ingestSource` and `defaultModel`.
  - Delete `ingest-stub.ts`.
- Verify:
  - `npm run build --workspace @repo/worker` passes.
  - `node apps/worker/dist/index.js` with no key exits with a clear message, before connecting.
  - With the key, it starts and consumes.
  - Optionally, `docker build -f apps/worker/Dockerfile .` produces an image that starts (this proves the externals are installed).
- Depends on: 2.2.

**2.4 Pipeline integration tests** (BG-12)

- Steps:
  - Add `src/test/database.ts` and the second global setup.
  - Add `pipeline.int.test.ts`, which seeds users and notes with Prisma, uses `MockLanguageModelV4`, sets `retryDelayMs` to 200 and captures events per owner:
    - BA1: 3 chunks → 3 items, and one event `{items_created: 3, chunks: 3, chunks_pending: 0, budget_exhausted: false}`. Then a 300 ms quiet window, with the `ingest` and retry-wait queues empty.
    - BA2: 45 chunks → 45 items, 45 model calls, one event.
    - Cap: `maxChunksPerRun: 2`, `maxRuns: 3` → exactly 6 items and one event with `chunks_pending: 39`.
    - No progress: an always-unusable model → 1 run, 0 items, one event, no follow-up.
    - BA3: worker A's model hangs after 2 calls; A's channel is closed; worker B finishes. Then every chunk has exactly one live item and the event total equals the chunk count.
    - BA4: the model throws → parked with `x-attempt: 3`, and `ingest.failed`.
    - BA5: the budget allows 2 calls on 5 chunks → 2 items and one event with `budget_exhausted: true, chunks_pending: 3`; nothing in the retry or `ingest` queues.
- Verify: `npm run test:integration --workspace @repo/worker` is green twice in a row (no flakiness).
- Depends on: 2.3.

### Phase 3: Web

**3.1 Publisher** (BG-5, BG-6, BG-8)

- Steps:
  - Add `lib/jobs.ts` and `getJobsEnv`.
  - Add `serverExternalPackages`.
  - Update the deps.
  - Add the unit and integration Vitest configs and the `test:integration` script.
  - Add `lib/jobs.int.test.ts`:
    - a published job lands on `ingest` with `x-attempt: 1`;
    - an unreachable URL (`amqp://…@127.0.0.1:1`) rejects in < 2.5 s;
    - after the cached connection is closed by force, the next publish reconnects and succeeds;
    - two concurrent first publishes open one connection.
- Verify: `npm run test --workspace @repo/web` excludes the int tests; the web int tests are green; `npm run build --workspace @repo/web` passes and `.next/standalone` contains `amqplib`.
- Depends on: 1.1.

**3.2 Route** (BG-7)

- Steps:
  - Add `requestQuestions`, `getNoteForGeneration`, and the route glue.
  - Delete `lib/llm-env.ts`.
  - Add `generate-questions.test.ts` (fakes, fake timers):
    - 401;
    - 404 for a non-uuid, missing or foreign note;
    - 202 with the exact job, including `run: 1` and `requested_at` from `now`;
    - 503 when publish rejects;
    - 503 at 3 s when publish hangs.
- Verify:
  - Unit tests pass.
  - A manual `curl` against the dev server with RabbitMQ stopped answers 503 within 5 s.
  - `grep` shows no `@repo/llm` or `@repo/ingest` under `apps/web`.
- Depends on: 3.1.

**3.3 Note page** (BG-13)

- Steps:
  - Pass the `sourceId` prop through page → editor → button.
  - Add `generate-questions-state.ts` and its tests: every transition; events ignored outside waiting; a late event after slow; timeout only from queued.
  - Rewrite the component: subscribe on mount, run the timer effect, keep the wording from §4.5.
- Verify: unit tests pass; `npm run typecheck --workspace @repo/web` passes; a manual run of the dev stack (web, realtime on 4100, worker with a real key) shows click → result.
- Depends on: 3.2.

**3.4 Browser test** (BG-14)

- Steps: add `e2e/generate.e2e.mts`. It signs up and creates and types a note, then:
  - a foreign-source event leaves the page still generating, and this source's event shows "Made 3 new questions." with "Review them";
  - `page.clock` + 61 s → the slow text, and a late event still shows the result;
  - `ingest.failed` → its message;
  - a reload while queued → the idle button.
- Verify: `npm run test:e2e -- --output <dir outside apps/web>` (Turbopack reload-loop quirk); all E2E tests green, existing ones included.
- Depends on: 3.3.

### Phase 4: Deploy and docs

**4.1 Env and compose** (BG-15, §4.6)

- Steps: update both `.env.example` files and `compose.prod.yml`.
- Verify: `docker compose -f deploy/compose.prod.yml config` with a sample `.env` passes, and fails with a clear message when the key is missing.
- Depends on: 2.1, 3.1.

**4.2 Docs and final verification**

- Steps:
  - Add `apps/worker/README.md`.
  - In `task-distribution.md`, tick the worker, consumer and events boxes, note that "publish on the Generate click" is done while `document.changed` is still open, and update the §4 seams row.
  - Final checks:
    - `npm run check`.
    - All integration tests.
    - E2E.
    - A **manual smoke** on the full dev stack with a real key: a 3-chunk note, a 25-chunk note (one follow-up), `docker compose stop rabbitmq` → a 503 on click, and killing the worker process mid-run → no duplicates after restart.
- Verify: everything green; the smoke results are written in the PR description.
- Depends on: all.

---

## 9. Verification matrix

| Criterion                         | Test                                                                 | Subtask  |
| --------------------------------- | -------------------------------------------------------------------- | -------- |
| BA1                               | `apps/worker/src/pipeline.int.test.ts` "3 chunks"                    | 2.4      |
| BA2                               | `pipeline.int.test.ts` "45 chunks", "cap", "no progress"             | 2.4      |
| BA3                               | `pipeline.int.test.ts` "worker dies mid-run" + manual kill           | 2.4, 4.2 |
| BA4                               | `pipeline.int.test.ts` "model throws"                                | 2.4      |
| BA5                               | `pipeline.int.test.ts` "budget"                                      | 2.4      |
| BA6                               | `apps/web/lib/generate-questions.test.ts` + `lib/jobs.int.test.ts`   | 3.1, 3.2 |
| BA7                               | `apps/worker/src/env.test.ts`                                        | 2.1      |
| BA8                               | `apps/web/e2e/generate.e2e.mts` + `generate-questions-state.test.ts` | 3.3, 3.4 |
| BA9                               | `npm run check`, docs diff                                           | 4.2      |
| BR5.1 fixtures                    | `packages/contracts` `fixtures.test.ts`, `jobs.test.ts`              | 1.1      |
| BR2.3 deleted source, unsupported | `consumers/ingest.test.ts`                                           | 2.2      |
| BR1.6 / BG-9 serialization        | `consumers/ingest.test.ts`                                           | 2.2      |

---

## 10. Risks

| #   | Risk                                                                                | Mitigation                                                                                                                                                   |
| --- | ----------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| R1  | Anurag rejects or delays the contract change                                        | Ask before 2.2 starts building on it. Fallback: job fields as AMQP headers (BG-2), and an event with only `items_created` (the UI degrades to one sentence). |
| R2  | Gemini free-tier rate limits with prefetch 4 → 429 → parked jobs                    | Watch `jobs.parked` after deploy; lowering prefetch is a one-line change, but tuning is out of scope.                                                        |
| R3  | Big notes always show the slow message                                              | It is accurate ("will appear in Review"), and the late event still updates the page.                                                                         |
| R4  | The deploy fails until the VM's `.env` has the key                                  | Rollout step 2 (§11); this is the intended loud failure.                                                                                                     |
| R5  | Next bundling or tracing of `amqplib`                                               | `serverExternalPackages`, and 3.1 checks `.next/standalone`.                                                                                                 |
| R6  | A dev without a key: the worker exits on `npm run dev`                              | `tsx watch` should stay alive after the crash, keeping the other turbo tasks running; check this in 2.3 and document it in the README.                       |
| R7  | Merge conflict with the queue-ranker branch in `packages/docs/task-distribution.md` | Touch only the Phase 2 section and the §4 row.                                                                                                               |
| R8  | A user spamming the button causes DB work (no LLM cost on an unchanged note)        | The button is disabled while waiting; server rate limiting is out of scope.                                                                                  |
| R9  | Clock skew between web and worker would skew counts (BG-1)                          | Same VM; a skew of a few seconds only affects items made in that window.                                                                                     |

---

## 11. Rollout

1. Merge only after Anurag has approved the contract change (1.1) and the route and component change (§13 Q2).
2. **Before deploying**, add `GOOGLE_GENERATIVE_AI_API_KEY` (and optionally `LLM_DAILY_BUDGET_USD`) to `$APP_DIR/.env` on the VM; otherwise `compose up` refuses to start.
3. Deploy every image together: the web and the worker share the strict contracts (E19).
4. Smoke test on staging:
   - Click on a short note.
   - Check the worker logs.
   - Look at the RabbitMQ dashboard over an SSH tunnel: `ingest` drains and `jobs.parked` stays empty.

**Rollback:** revert and redeploy. A follow-up job left in the queue is parked as invalid by the old worker; purge `jobs.parked` after looking at it. There is no data to undo.

---

## 12. Conventions for the implementing session

- Read the files a subtask names. For any `apps/web` change, read `apps/web/AGENTS.md` and the matching guide in `node_modules/next/dist/docs` first.
- Pure logic (`nextStep`, `reduce`, `requestQuestions`) takes its clock and effects as arguments; IO stays in `app.ts`, `index.ts`, `lib/jobs.ts` and the route.
- No changes to `packages/ingest`, `packages/llm`, `packages/db` or realtime. `packages/contracts` changes only through 1.1. No new third-party packages; pin the existing versions exactly.
- Doc comments on exported symbols; constants named and exported (`MAX_RUNS_PER_CLICK`, `PUBLISH_DEADLINE_MS`, `CONNECT_TIMEOUT_MS`, `SLOW_AFTER_MS`); Prettier width 100.
- Unit tests in `*.test.ts`; RabbitMQ or Postgres tests in `*.int.test.ts` (fresh ids, per-test owners, queues purged before each test).
- E2E with `--output` outside `apps/web`. Stop `next dev` by its node process, not only the npm wrapper.
- Git: `feat/background-generation` in the worktree, one conventional commit per subtask. Commit, push and open a PR only when the user says so; never stage `docs/`. The PR is flagged **contract change** and asks Anurag to review it.

---

## 13. Open questions for review

1. **Contract change (BG-2, BG-3, BG-4).** It adds two optional job fields, three optional event fields and the queued ack, and deprecates the old response. **Recommendation: ask Anurag now, before 2.2. The brief already says it needs his approval.**
2. **Ownership.** The route and `generate-questions.tsx` are Anurag's (PR #22). **Recommendation: Vaibhav implements them and Anurag reviews those files in the same PR.**
3. **BG-1: how the final event gets its totals.** Option one is to count the questions made since `requested_at`; option two is to carry a running total through each follow-up job. **Recommendation: count since `requested_at`. It stays correct when a run is retried or redelivered.**
4. **BG-14: the browser test.** Option one fakes the POST and the socket in Playwright, with no CI change. Option two adds RabbitMQ, realtime and the worker to the CI e2e job. **Recommendation: fake them.**
5. **BG-6: `RABBITMQ_URL` in the web app.** Option one is a lazy getter, where a missing URL means a 503. Option two puts it in the required server env, where a missing URL stops the app. **Recommendation: the lazy getter.**
