# 05 · Review pipeline — from "question shown" to "one row in `review_log`"

> **Package:** `packages/revision` (`grading/`, `record/`) · **API:** `apps/web/app/api/review/*` · **Owner:** Vaibhav · **Phase:** v1 in 1, full in 3
> **This is the write path.** Every answer — solo or duel, MCQ or short answer — goes through exactly one function, `recordReview()`, which writes `review_log` and `card_state` in one transaction. Nothing else in the codebase may write those tables.

---

## 1. The stages

```mermaid
flowchart LR
  P["1 Present<br/>GET /review/next"] --> C["2 Confidence<br/>Sure / Think so / No idea"]
  C --> A["3 Answer<br/>POST /review/answer"]
  A --> G["4 Grade correctness<br/>objective, never self-reported"]
  G --> M["5 Map to FSRS grade<br/>confidence x correct x speed"]
  M --> S["6 Schedule<br/>scheduler.next()"]
  S --> W["7 Commit<br/>review_log + card_state<br/>one transaction"]
  W --> R["8 Respond<br/>reveal, citation,<br/>misconception flag"]
```

| Stage               | Where                       | Pure?                                                    | Section               |
| ------------------- | --------------------------- | -------------------------------------------------------- | --------------------- |
| 1 Present           | web route + `queue/session` | reads DB                                                 | §2                    |
| 2 Confidence        | client                      | —                                                        | §2                    |
| 3 Answer            | web route                   | validates token                                          | §8                    |
| 4 Grade correctness | `grading/gradeResponse`     | MCQ/cloze pure; short answer calls Anurag's LLM function | §3                    |
| 5 Map to grade      | `grading/mapping`           | **pure**                                                 | §5                    |
| 6 Schedule          | `packages/scheduler`        | **pure**                                                 | [04](04-scheduler.md) |
| 7 Commit            | `record/commitReview`       | DB transaction                                           | §7                    |
| 8 Respond           | web route                   | —                                                        | §8                    |

Why two signals: standard flashcards ask "how well did you remember?" _after_ showing the answer, which is a memory of a memory contaminated by what you just saw. Here **confidence is collected before the reveal** and **correctness is graded objectively**. Crossing the two is what makes "confident and wrong" visible ([§6](#6-misconceptions)).

---

## 2. Presenting an item

### 2.1 What the client may see

The client never receives the answer. `GET /api/review/next` returns a `ReviewItemView` ([§8](#8-api-contracts)): prompt, item type, and for MCQ the options as `{ id, text }`. No `answer`, no `rubric`, no `correct` flag. The rubric is shown _after_ reveal for short-answer items (a v0.2 risk-table mitigation: "show the rubric to the student").

MCQ options are **re-shuffled at presentation** using a PRNG seeded by the review id. Stored order is irrelevant, students cannot learn "the answer is usually B", and answers refer to `option_id`, never an index.

### 2.2 The presentation token

On `next`, the server mints a signed, stateless token:

```
presentation_token = base64url( payload ) . HMAC_SHA256( REVIEW_TOKEN_SECRET, payload )
payload = { rid: <review id, uuid v7>, uid, iid: <item id>, sid: <session id>, t0: <presented_at ms>, exp: t0 + 6h }
```

It does four jobs without any server-side state:

1. **Idempotency key.** `rid` becomes `review_log.id`. A retried or double-clicked submit hits the same id ([§7](#7-the-transaction)).
2. **Authenticity.** The answer endpoint accepts only items that were actually presented to this user.
3. **Server-side timing.** `t0` gives a server-measured lower bound on latency.
4. **No leakage of the answer.** The answer is not in it. (Corrected 2026-10-21: the payload is only base64url-encoded, so the item id _is_ readable. That is harmless, because `item.id` is sent with the item anyway; only encryption would hide it.)

### 2.3 Where the confidence buttons go — decision

`task-distribution.md` Phase 1 leaves open whether MCQ options appear before or after the confidence pick. **Recommendation, to lock in Phase 1:**

> Show stem **and** options immediately. Options are disabled until the student taps _Sure / Think so / No idea_. Latency starts at first render and ends at submit.

Reasons: an MCQ stem is often unanswerable without its options ("Which of the following…"); real exams show options, so confidence measured with options visible matches the condition it is meant to predict; and calibration compares confidence to correctness _under the same condition_, so any recognition bias is consistent and cancels in the curve. The cost is that the tap time (~1 s) is included in `latency_ms`; since "fast/slow" is relative to the student's own median it does not matter. For cloze and short answer the order is: prompt → confidence → text box enabled.

---

## 3. Grading correctness

`correct` is **objective**. Self-reported correctness is never accepted.

| Item type    | Method                                                                         | Cost                         | Result source                                           |
| ------------ | ------------------------------------------------------------------------------ | ---------------------------- | ------------------------------------------------------- |
| MCQ          | `selected option_id === item.answer_option_id`                                 | free                         | local                                                   |
| Cloze        | normalised exact match against `items.options.accepted[]`, with typo tolerance | free                         | local                                                   |
| Short answer | rubric-based LLM grading, `gradeShortAnswer(item, text)` (Anurag)              | LLM call, capped per session | async via worker, [§8.3](#83-short-answer-asynchronous) |

### 3.1 Cloze matching

```
normalise(s) = NFKC(s) → casefold → trim → collapse internal whitespace → strip trailing/leading punctuation
```

An answer is correct if, for any `accepted[i]`:

1. `normalise(answer) === normalise(accepted[i])`; or
2. both parse as decimal numbers and are equal within 1e-9 relative; or
3. `len(normalise(accepted[i])) ≥ 6` and Damerau–Levenshtein distance ≤ 1 (one typo or transposition).

Rule 3 exists because failing a student for a typo teaches nothing and corrupts the memory signal. Rule 3 is deliberately narrow: it never applies to short answers (< 6 chars), where one edit can be a different word.

**Seam with Anurag:** cloze items must carry `options: { accepted: string[] }` with the canonical answer first. This needs to be in the `Item` Zod shape ([11](11-decisions.md) C-3). Without alternatives cloze grading produces unfair false negatives and the engine will punish correct knowledge.

### 3.2 Short answer

The grader returns `{ correct: boolean, score: number, feedback: string }`. The engine uses only `correct` (binary, as in the `review_log` contract). The score and feedback go to the UI. The rubric is shown to the student after the answer. A student-visible "disagree" flag is a parking-lot item (grader quality feedback), not MVP.

---

## 4. Latency and "fast vs slow"

The mapping in §5 gives _Easy_ only to answers that are correct, confident **and fast**. Fast is defined **relative to that student's own typical speed on that item type**, never an absolute threshold.

```
median_ms(user, type) = median( latency_ms of the user's last 50 SOLO reviews of items of this type,
                                considering only latency_ms ≤ 120 000 )
valid only if the sample has ≥ 10 reviews
fast  ⟺  valid median exists  ∧  latency_ms ≤ FAST_RATIO · median_ms        (FAST_RATIO = 1.0)
```

```sql
SELECT percentile_cont(0.5) WITHIN GROUP (ORDER BY latency_ms) AS median_ms, count(*) AS n
FROM (
  SELECT rl.latency_ms
  FROM review_log rl JOIN items i ON i.id = rl.item_id
  WHERE rl.user_id = $1 AND rl.context = 'solo' AND i.type = $2
    AND rl.latency_ms IS NOT NULL AND rl.latency_ms <= 120000
  ORDER BY rl.reviewed_at DESC
  LIMIT 50
) recent;
```

Rules:

- **The review being graded is not in its own median** (the query runs before the insert).
- **Duels are excluded.** Time pressure changes how people answer.
- **Cold start is conservative:** without a valid median, a confident-correct answer is _Good_, never _Easy_. We do not hand out large stability jumps without evidence.
- **Idle outliers** (tab left open) are excluded from the median by the 120 s cap but still logged raw.
- Median is cached in memory per `(user, type)` for 5 minutes. A stale median for five minutes is harmless.
- `latency_ms` is logged **from Phase 1**, long before it is used (Phase 3). Evaluation needs history ([01](01-overview.md) principle P1).
- **As built (VS1, D-38, D-39):** `latencyMediansFromDb()` in `grading/latency.ts` is a typed Prisma query equal to the SQL above plus an explicit `id ≠` the review being graded (so it also holds on a replay) and a `(reviewed_at, id) DESC` tie-break. It runs **only** for solo _Sure + correct_ (`speedMatters()`), before the transaction. The 5-minute cache lives in the web app only (`apps/web/lib/review-engine.ts`), keyed by `(user, type)`, timed on the injected clock, and stores valid medians only; `recordReview()` defaults to the uncached source.

**Known limit.** MCQ latency includes reading time, which scales with prompt length; one student's "fast" on a long stem may be another's "slow" on a short one. Item-length normalisation is a possible later refinement; the median-per-type already removes most of the effect.

Server-side clamp: `latency_ms = min(client_latency_ms, server_elapsed_ms)`, where `server_elapsed_ms = answered_at − t0`. A client cannot claim to have taken longer than it did; it can claim less (accepted — there is no adversary here worth defending against).

---

## 5. Mapping signals to an FSRS grade

### 5.1 The table (`mapping = 'spec-v1'`)

| Context | Confidence | Correct | Speed                    | Grade         | Misconception               |
| ------- | ---------- | ------- | ------------------------ | ------------- | --------------------------- |
| solo    | Sure       | ✓       | fast                     | **Easy (4)**  | no                          |
| solo    | Sure       | ✓       | slow, or no valid median | **Good (3)**  | no                          |
| solo    | Think so   | ✓       | —                        | **Hard (2)**  | no                          |
| solo    | No idea    | ✓       | —                        | **Hard (2)**  | no — "never reward a guess" |
| solo    | Think so   | ✗       | —                        | **Again (1)** | no                          |
| solo    | No idea    | ✗       | —                        | **Again (1)** | no                          |
| solo    | **Sure**   | **✗**   | —                        | **Again (1)** | **yes**                     |
| duel    | — (null)   | ✓       | —                        | **Hard (2)**  | no                          |
| duel    | — (null)   | ✗       | —                        | **Again (1)** | no                          |

The duel rows implement `build-plan.md` §11 decision 2 (recommended: duels do not ask for confidence). They stay in the table until that decision is confirmed.

### 5.2 The function

```ts
// packages/revision/src/grading/mapping.ts — pure
export type Confidence = "sure" | "think_so" | "no_idea";

export interface Signals {
  context: "solo" | "duel";
  confidence: Confidence | null;
  correct: boolean;
  latencyMs: number | null;
  medianMs: number | null; // null if < 10 samples
}

export function mapGrade(s: Signals, cfg: GradingConfig): { grade: Grade; misconception: boolean } {
  if (s.context === "duel" || s.confidence === null)
    return { grade: s.correct ? 2 : 1, misconception: false };
  if (!s.correct) return { grade: 1, misconception: s.confidence === "sure" };
  if (s.confidence === "sure") {
    const fast =
      s.medianMs !== null && s.latencyMs !== null && s.latencyMs <= cfg.fastRatio * s.medianMs;
    return { grade: fast ? 4 : 3, misconception: false };
  }
  return { grade: 2, misconception: false };
}
```

A prototype of this function was run against eight of the nine rows above (all except _No idea + wrong_, which is identical to _Think so + wrong_ in the code); the outputs match the table.

### 5.3 Why this shape

- **Confidence discounts correctness; it is not a separate label.** A lucky guess (correct, low confidence) earns only _Hard_. Otherwise it would inflate stability and the item would drift to under-review.
- **A miss is a miss, regardless of confidence, for FSRS.** _Sure+wrong_ and _No idea+wrong_ both give _Again_; FSRS updates `D` and `S` identically. What differs is _urgency_, handled by the misconception flag, which is outside the scheduler.
- **Only three confidence levels.** Five adds noise at this data scale.
- **Watch how often Easy fires.** The median is taken over _all_ solo reviews of the type (as `mvp-spec-v0.2.md` §7.4 says), but confident-correct answers are the _fastest_ group, so well over half of them will count as fast. Expect most _Sure+correct_ answers to become _Easy_ for a student who knows the material. That is generous: _Easy_ gives ×5.1 stability against ×3.2 for _Good_ ([04](04-scheduler.md) §6.2). If evaluation shows stability is over-estimated for this group, lower `FAST_RATIO` (e.g. 0.8) or compute the median over correct answers only; neither touches any other code. The share of _Easy_ among _Sure+correct_ is a dashboard metric for the evaluation ([09](09-evaluation.md) §4).

### 5.4 Mapping variants (for evaluation only)

`GradingConfig.mapping` selects the function, so [09](09-evaluation.md) can replay one log under several policies:

| Id           | Rule                                              | Purpose                                             |
| ------------ | ------------------------------------------------- | --------------------------------------------------- |
| `spec-v1`    | table above                                       | production                                          |
| `blind-v0`   | correct → Good, wrong → Again, confidence ignored | the "confidence-blind baseline" in v0.2 §12.2       |
| `lenient-v1` | as `spec-v1` but _Think so + correct_ → Good      | tests whether _Hard_ for "Think so" under-schedules |

---

## 6. Misconceptions

### 6.1 Definition

```
misconception(review) ⟺ context = 'solo' ∧ confidence = 'sure' ∧ correct = false
```

It is **derived**, not stored as a column on `review_log`: the three inputs are already there. Analytics query it with that predicate. Duel answers can never be misconceptions (no confidence).

### 6.2 State — `card_state.misconception_until`

```
after each review of (user, item):
  misconception_until = startOfNextLocalDay(reviewed_at, user_tz)   if misconception(review)
                      = NULL                                         otherwise
```

- It is a **pure function of the latest review**. Any later review other than another _Sure+wrong_ clears it. This keeps replay trivial ([03](03-data-model.md) §6): `rebuildCardState` only needs the last row per item.
- An item is an **open misconception** while `misconception_until IS NOT NULL`.
- **Effective due date** used by the queue: `LEAST(due_at, COALESCE(misconception_until, due_at))`. The override only ever _pulls due earlier_, it can never delay.
- The retest is available from the **start of the next local day**, not "24 hours later" — so a 21:00 mistake is retested in tomorrow's morning session, not tomorrow at 21:00.
- **As built (VS1, D-37, D-41):** for a fresh card, FSRS's own `due_at` is +1 day (21:00 tomorrow); the override makes it due from local midnight, the same local date but earlier in the day. The zone is `userTimeZone()`: `revision_settings.timezone`, or `Asia/Kolkata` without a row or with an unknown zone; no row is ever created. Until the ranker exists, `GET /api/review/next` picks by effective due date and categorises any card with `misconception_until` set as `"misconception"`.

### 6.3 What the flag does — two separate layers

1. **FSRS layer** — sees grade _Again_ and updates `D`/`S` exactly as for any miss.
2. **Queue layer** — sees `misconception_until`; (a) forces the item into the next day's candidate pool ([06](06-queue-ranker.md) §2), (b) adds the `w3 · misconception_flag` priority boost, (c) reserves it a slot in the 15% misconception reserve.

Real numbers ([04](04-scheduler.md) §6.4): mature item `S = 100` → FSRS's own next interval after _Again_ is 4 days; the override makes it 1. For a fresh item FSRS already says 1 day, so the override is a no-op on timing but the flag still drives priority and the dashboard.

### 6.4 The learning-moment response

When `commitReview` detects a misconception, the response carries the material the UI needs for _"You were confident that X. Here's what your notes say."_:

```ts
misconception: { item_id, your_answer, correct_answer, citation: Citation }
```

This is the hand-off to Anurag's explanation flow ([10](10-implementation-plan.md) §6). No queue or event is required for that moment — the data is in the same response. The dashboard's misconception list re-derives the same facts from the log later ([08](08-analytics.md) §4).

### 6.5 What counts as "recovered"

Not part of runtime logic; defined for analytics and evaluation. A misconception event at review `k` of an item is **recovered** if reviews `k+1` and `k+2` of that item (solo) are both _correct_ with _Sure_. Fewer than two later reviews → **censored**, reported separately. See [09](09-evaluation.md) E4.

---

## 7. The transaction

### 7.1 Signature

```ts
// packages/revision/src/record/recordReview.ts
export interface RecordReviewInput {
  reviewId: string; // uuid v7; from the presentation token (solo) or server (duel)
  userId: string;
  itemId: string;
  context: "solo" | "duel";
  confidence: Confidence | null; // null only for duel
  response: Response; // { kind:'mcq', optionId } | { kind:'text', text }
  latencyMs: number | null;
  sessionId?: string;
  pregraded?: { correct: boolean; feedback?: string }; // set by the worker for short answers
}

export interface Deps {
  db: Db;
  clock: { now(): Date };
  registry: SchedulerRegistry;
  config: RevisionConfig;
  gradeShortAnswer: GradeFn;
}

export function recordReview(input: RecordReviewInput, deps: Deps): Promise<ReviewResult>;
```

Everything impure is injected — notably `clock`. The synthetic-student generator ([09](09-evaluation.md) §5) runs the **production** `recordReview` with a simulated clock, so it exercises the real code path.

### 7.2 Algorithm

```ts
async function commitReview(input, deps) {
  const now = deps.clock.now();
  const item = await loadReviewableItem(deps.db, input.userId, input.itemId); // throws if no access or retired
  const median =
    input.context === "solo" ? await latencyMedian(deps.db, input.userId, item.type) : null; // outside tx

  return deps.db.transaction(async (tx) => {
    await tx.advisoryXactLock(`${input.userId}:${input.itemId}`); // serialise per (user,item)

    const prior = await tx.reviewLog.byId(input.reviewId);
    if (prior) return resultFromLog(prior, { idempotentReplay: true }); // double submit → same answer

    if (
      input.context === "solo" &&
      (await tx.reviewLog.recentSolo(input.userId, input.itemId, now, 30_000))
    )
      throw new DuplicateReviewError(); // two tabs, one question

    const row = await tx.cardState.get(input.userId, input.itemId); // may be null
    const sched = row ? deps.registry.get(row.scheduler_version) : deps.registry.active;
    const state = row?.state ?? sched.initial();

    const correct = input.pregraded?.correct ?? gradeLocally(item, input.response);
    const { grade, misconception } = mapGrade(
      { ...signals(input, correct, median) },
      deps.config.grading,
    );

    const rBefore = state.last_review_at ? sched.retrievability(state, now) : null;
    const next = sched.next(state, grade, now);

    await tx.reviewLog.insert({
      id: input.reviewId,
      item_id: item.id,
      user_id: input.userId,
      reviewed_at: now,
      grade,
      confidence: input.confidence,
      correct,
      latency_ms: input.latencyMs,
      elapsed_days: state.last_review_at ? daysBetween(now, state.last_review_at) : 0,
      context: input.context,
      scheduler_version: sched.version,
      response: input.response,
    });
    await tx.cardState.upsert({
      user_id: input.userId,
      item_id: item.id,
      scheduler_version: sched.version,
      state: next,
      due_at: next.due_at,
      misconception_until: misconception ? startOfNextLocalDay(now, userTz) : null,
      updated_at: now,
    });
    return buildResult({ item, correct, grade, misconception, rBefore, next });
  });
}
```

### 7.3 Guarantees

| Property                                                                     | Mechanism                                                                                                                      |
| ---------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| **Atomic** — a log row without a state update (or the reverse) is impossible | single DB transaction; failed insert rolls back the upsert                                                                     |
| **Idempotent** — retries and double-clicks never double-count                | `review_log.id` primary key = presentation `rid`; check inside the lock                                                        |
| **Serialised** per `(user, item)`                                            | `pg_advisory_xact_lock(hashtext(user‖item))`                                                                                   |
| **Append-only log**                                                          | no `UPDATE`/`DELETE` privilege on `review_log` for the app role; only account erasure removes rows ([03](03-data-model.md) §8) |
| **Replayable** — `card_state` is a cache of `fold(next, review_log)`         | scheduler pure; time injected; `reviewed_at` comes from `clock`, not SQL `now()`                                               |
| **Version-consistent**                                                       | the stored state is advanced by the scheduler version that produced it; migration happens by rebuild, not in-line              |

The advisory lock is taken inside the transaction, so it is released at commit/rollback. The median query runs _before_ the transaction: a slightly stale median is acceptable and it keeps the lock short.

---

## 8. API contracts

All shapes live in `packages/contracts` with Zod schemas and fixtures; CI validates fixtures against schemas ([10](10-implementation-plan.md) §3). Anurag's review-adjacent UI builds against these fixtures first.

### 8.1 Session and next item

```ts
// POST /api/review/session            → get-or-create today's session (idempotent per local date)
type SessionView = {
  session_id: string;
  local_date: string; // 'YYYY-MM-DD' in the user's tz
  budget_sec: number;
  remaining_sec: number;
  planned: number;
  done: number;
  composition: { review: number; misconception: number; new: number };
  exam_ids: string[];
};

// GET  /api/review/next                → next unanswered item of today's session
type NextResponse =
  | { state: "ok"; item: ReviewItemView; progress: SessionProgress }
  | { state: "done_for_today"; can_extend: boolean }
  | { state: "nothing_due" };

type ReviewItemView = {
  presentation_token: string;
  category: "review" | "misconception" | "new";
  item: {
    id: string;
    type: "mcq" | "cloze" | "short";
    prompt: string;
    options?: { id: string; text: string }[]; // mcq only; shuffled; never marks the answer
    topic?: { id: string; name: string };
  };
};
```

`POST /api/review/session/extend` appends another budget's worth of items (new-item cap lifted) — the "study more" button. See [06](06-queue-ranker.md) §8.

### 8.2 Answer

```ts
// POST /api/review/answer
type AnswerRequest = {
  presentation_token: string;
  confidence: Confidence; // required for solo
  response: { kind: "mcq"; option_id: string } | { kind: "text"; text: string };
  client_latency_ms: number;
};

type AnswerResponse =
  { status: "graded"; result: ReviewResult } | { status: "grading"; review_id: string }; // short answer; result arrives on /events

type ReviewResult = {
  review_id: string;
  item_id: string;
  correct: boolean;
  correct_answer: string;
  feedback?: string;
  rubric?: string;
  citation: Citation; // contracts/Citation, see build-plan §7.2
  grade: 1 | 2 | 3 | 4;
  retrievability_before: number | null;
  next_due_at: string;
  scheduled_days: number;
  misconception?: { your_answer: string; correct_answer: string; citation: Citation };
  idempotent_replay: boolean;
};
```

| HTTP | When                                                                                                                      |
| ---- | ------------------------------------------------------------------------------------------------------------------------- |
| 200  | graded, or idempotent replay                                                                                              |
| 202  | accepted for async grading (short answer)                                                                                 |
| 400  | malformed body, bad/expired/forged token                                                                                  |
| 403  | user lost access to the item's source since presentation                                                                  |
| 409  | duplicate answer within 30 s from another tab                                                                             |
| 410  | item retired after presentation — nothing recorded; UI skips to next                                                      |
| 422  | `option_id` not an option of this item                                                                                    |
| 429  | LLM budget exhausted (short answer only) — nothing recorded, item stays in the queue, UI says "grading unavailable today" |

**`next_due_at` (VS1, D-42).** It is the card's **effective** due date. After an answer that leaves an open misconception it is the next local midnight, and `scheduled_days = max(1, round(days to it))`, so the UI says "tomorrow"; for every other answer it is the scheduler's `due_at`, as before.

### 8.3 Short answer (asynchronous)

Short-answer grading **always** goes through the worker ([11](11-decisions.md) D-12). A timeout race ("sync, fall back to async if > 2 s") can bill the LLM twice and doubles the code paths.

```mermaid
sequenceDiagram
  participant UI as Browser
  participant API as web /review/answer
  participant MQ as RabbitMQ
  participant W as worker
  participant LLM as gradeShortAnswer
  participant RT as realtime /events
  UI->>API: answer + token (short answer)
  API->>API: insert review_pending row
  API->>MQ: publish grade.short_answer
  API-->>UI: 202 grading, review_id
  MQ->>W: deliver
  W->>LLM: gradeShortAnswer(item, text)
  LLM-->>W: correct, feedback
  W->>W: recordReview(pregraded) - one transaction
  W->>MQ: publish grade.completed to user.<id>
  MQ->>RT: forward
  RT-->>UI: grade.completed + ReviewResult
```

- `review_pending(review_id, user_id, item_id, session_id, confidence, response, latency_ms, submitted_at, status)` makes the job durable and visible, lets the queue builder **exclude pending items** so they aren't re-served, and backs the fallback `GET /api/review/result/:review_id`, which the UI polls (1 s, up to 30 s) if the WebSocket is down.
- Redelivery is safe: `review_id` is the idempotency key. After repeated failures the message dead-letters and `review_pending.status = 'failed'`; the UI shows a retry, and no `card_state` change happens (nothing recorded).
- If p95 grading latency measured in Phase 3 is comfortably under ~1.5 s, a synchronous path may be added behind the same `commitReview`.

---

## 9. Duels through the same function

The duel server (Vaibhav's `apps/realtime`) calls `recordReview({ context: 'duel', confidence: null, ... })`.

- `reviewId` is generated **server-side** (there is no client token), latency is server-measured from "question sent" to "answer received".
- Grade via the duel rows of §5.1. No misconception, no median, no duplicate-window guard, no session.
- The answer **does** move `card_state`: a duel is "a revision session that happens to be competitive" (v0.2 §8).
- The row is excluded from: latency medians (§4), the calibration curve ([08](08-analytics.md) §3), and evaluation scoring ([09](09-evaluation.md) §2.4). It **is** included when replaying state, because it did change the memory model.

**Risk to watch.** Under time pressure a student may miss an item they know. A duel _wrong_ answer gives _Again_ and can crash the stability of a mature item (e.g. 100 → ~4 days). [09](09-evaluation.md) compares predictive accuracy on the review that follows a duel answer vs a solo answer; if duel-induced lapses distort the model, the fix is a mapping change (e.g. wrong in duel → _Hard_ when `R_before` is high), not a different write path.

---

## 10. Edge cases

| Case                                            | Behaviour                                                                               |
| ----------------------------------------------- | --------------------------------------------------------------------------------------- |
| Item retired between present and answer         | 410; nothing written                                                                    |
| User's access revoked (sharing removed)         | 403; nothing written; their existing `card_state` stays but the item leaves their queue |
| Same token submitted twice                      | second call returns the stored result, `idempotent_replay: true`                        |
| Same item answered in two tabs within 30 s      | second gets 409                                                                         |
| Answer arrives after token expiry (6 h)         | 400; the item is re-served by the next `next`                                           |
| `client_latency_ms` > 10 min or negative        | clamp to [0, 600 000]; keep raw clamp; excluded from median above 120 s                 |
| First review of an item (no `card_state`)       | state from `scheduler.initial()`; `elapsed_days = 0`; row inserted                      |
| Same-day second review (e.g. duel then solo)    | scheduler treats `t ≈ 0`: no stability growth (R ≈ 1); logged normally                  |
| Device clock skew                               | irrelevant: `reviewed_at` is server clock; client latency is clamped by server elapsed  |
| LLM budget exhausted for a short-answer item    | 429 as above; queue builder stops planning short-answer items for that user for the day |
| Scheduler version of stored state ≠ active      | advance with the stored state's own version; rebuild migrates later                     |
| Student answers with no confidence (client bug) | 400 for solo; never default a confidence — it would poison calibration                  |

---

## 11. Seams with Anurag's work

| Needs                                   | From                                       | Shape                                                                  | Until real                    |
| --------------------------------------- | ------------------------------------------ | ---------------------------------------------------------------------- | ----------------------------- |
| `Item` rows, MCQ then cloze/short       | Anurag                                     | `contracts/Item` (+ `options.accepted[]` for cloze, stable option ids) | fixture items                 |
| `gradeShortAnswer(item, text)`          | Anurag                                     | `{ correct, score, feedback }`, counts against LLM budget              | short-answer items hidden     |
| `Citation` for an item                  | Anurag                                     | build-plan §7.2 shape                                                  | plain snippet                 |
| `topic_id` on items                     | Anurag (Phase 3)                           | nullable until then                                                    | `topic_key = src:<source_id>` |
| `canAccessSource(userId, sourceId)`     | Vaibhav (owner-only) → Anurag adds sharing | in `packages/db`                                                       | —                             |
| `subscribe(type, handler)` on `/events` | Vaibhav                                    | client helper                                                          | —                             |
| Misconception explanation UI            | Anurag                                     | consumes `ReviewResult.misconception`                                  | plain text "see your note"    |

---

## 12. Tests

| Kind                   | What                                                                                                                                                                                                                                                               |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Table-driven unit      | all nine rows of §5.1; boundary `latency == median`; cold-start (`medianMs = null`) ⇒ _Good_; duel rows                                                                                                                                                            |
| Unit                   | cloze normalisation, numeric equivalence, typo rule (accepts 1 edit at ≥ 6 chars, rejects at < 6)                                                                                                                                                                  |
| Integration (Postgres) | happy path writes exactly one log row and one `card_state` row; **failed log insert leaves `card_state` unchanged**; same `reviewId` twice ⇒ one row; two parallel answers to the same item serialise; duplicate-window guard; retired item ⇒ error and no writes  |
| Property               | for any random review sequence, `card_state` equals `fold(next, review_log)` (replay equivalence, [03](03-data-model.md) §6); _Sure+wrong_ ⇒ `misconception_until` = next local midnight and `effective_due ≤ that`; _Sure+correct_ ⇒ `misconception_until = NULL` |
| API contract           | every fixture validates against its Zod schema; `GET /next` payload never contains `answer`, `rubric` or `correct` (response-body scan)                                                                                                                            |
