# 10: Humare project mein RabbitMQ: blueprint

Ab tak jo seekha, use humare project pe lagate hain. **Ye ek plan hai, bana hua code nahi.** Build tum karoge. Names aur contracts final karne se pehle Anurag ke saath ek baar dekh lena (`packages/contracts` ke changes ko dono ka approval chahiye, CODEOWNERS).

Ye blueprint in docs se match karta hai:

- `docs/build-plan.md` §5: `jobs` aur `events` exchanges, routing key `user.<id>`
- `packages/docs/revision-engine/05-review-pipeline.md` §8.3: short-answer grading ka async flow
- `packages/docs/revision-engine/02-architecture.md`: "RabbitMQ is used for exactly one thing in this engine: short-answer grading"

---

## 1. RabbitMQ kahan-kahan

| Phase | Message                                                  | Type    | Kaun bhejta hai                         | Kaun leta hai             |
| ----- | -------------------------------------------------------- | ------- | --------------------------------------- | ------------------------- |
| 2     | `ingest.requested`                                       | command | web (PDF upload), realtime (note badla) | worker                    |
| 2     | `items.generate`                                         | command | worker (chunks reconcile karne ke baad) | worker                    |
| 3     | `grade.short_answer`                                     | command | web (`POST /api/review/answer`)         | worker                    |
| 2–3   | `ingest.completed` / `ingest.failed` / `grade.completed` | event   | worker                                  | realtime → browser socket |

---

## 2. Topology (sujhaav)

```
                         ┌─ "ingest.requested" ───▶ ( ingest )             ─┐
 web / realtime ──▶ [ jobs ] ─ "items.generate" ───▶ ( items.generate )     ─┼──▶ worker
     (topic)             └─ "grade.short_answer" ─▶ ( grade.short_answer )  ─┘     │
                              ▲                          │                         │
                              │                          │ koi bhi dead-letter     │ fail, attempt < MAX:
                              │                          ▼ (crash loop)            │ nayi copy (x-attempt+1)
                              │                   ( jobs.parked ) ◀── attempt ≥ MAX │
                              │                                                    ▼
                              └──── expire (10s) ── ( jobs.retry.wait ) ◀── [ jobs.retry ] (topic, "#")

 worker ──▶ [ events ] ── "user.*" ──▶ ( amq.gen-... exclusive, har realtime ki apni ) ──▶ realtime ──▶ socket
             (topic)       routing key: user.<id>
```

| Cheez                                            | Type / settings                                          | Kyun                                                                                                                                |
| ------------------------------------------------ | -------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| `jobs`                                           | topic exchange, durable                                  | Saare commands. Naya job type = nayi binding, producer change nahi                                                                  |
| `ingest`, `items.generate`, `grade.short_answer` | quorum, durable; DLX `""` + routing key `jobs.parked`    | Quorum = delivery limit. Dead-letter seedha parking lot (chapter 07 ka jaal)                                                        |
| `jobs.retry`                                     | topic exchange, durable, binding `#` → `jobs.retry.wait` | Worker retry copies yahan bhejta hai, **original routing key** ke saath                                                             |
| `jobs.retry.wait`                                | quorum; `x-message-ttl: 10000`; DLX `jobs`               | **Ek hi** waiting room sab job types ke liye: expire hone pe routing key wahi rehti hai, to message apni sahi queue mein lautta hai |
| `jobs.parked`                                    | quorum, durable, **koi DLX nahi**                        | Yahan aaya to ruk gaya, insaan dekhega. Count > 0 = alert                                                                           |
| `events`                                         | topic exchange, durable                                  | Khabrein (`user.<id>`)                                                                                                              |
| realtime ki queue                                | `assertQueue("", { exclusive: true })`, binding `user.*` | Realtime band → queue khatam. Notification chhoote to UI poll karta hai                                                             |

10 second ka retry delay ek shuruaat hai. LLM ke outage ka pattern dekh ke badalna (ya chapter 07 ka exponential backoff).

---

## 3. Message contracts (`packages/contracts`)

Messages ko WebSocket envelope ki tarah Zod mein likho. Isse web (bhejne wala) aur worker (lene wala) ek hi shape pe chalenge.

```ts
// SKETCH: packages/contracts/src/jobs.ts
import { z } from "zod";

export const gradeShortAnswerJobSchema = z.object({
  type: z.literal("grade.short_answer"),
  v: z.literal(1),
  reviewId: z.string().min(1), // idempotency key. Baaki data worker review_pending se padhega
});

export const ingestRequestedJobSchema = z.object({
  type: z.literal("ingest.requested"),
  v: z.literal(1),
  sourceId: z.string().min(1),
  version: z.number().int().nonnegative(), // purana event naye ko overwrite na kare (chapter 08)
});
```

**Events ke liye naya schema banane ki zaroorat nahi.** `packages/contracts/src/ws.ts` mein `wsEnvelopeSchema` (`{ type, payload, request_id? }`) pehle se hai. Worker event body ko seedha isi shape mein bheje:

```ts
// worker publish karta hai, routing key: user.<id>
{ "type": "grade.completed", "payload": { /* ReviewResult */ } }
```

Realtime ka kaam bas itna hai: `wsEnvelopeSchema.safeParse()`, phir us user ke socket pe as-is forward.

Messages **patle** hain (claim check, chapter 09): grading job mein sirf `reviewId`, ingest mein sirf `sourceId` + `version`. PDF ya answer ka text message mein nahi jaata.

---

## 4. Short-answer grading: poora flow

Spec ka sequence (§8.3), RabbitMQ ki details ke saath:

```
Browser        web /api/review/answer             RabbitMQ                  worker                              realtime
   │ answer ──▶ 1. review_pending row (status = queued)
   │            2. publish grade.short_answer ──▶ [jobs] → (grade.short_answer)
   │               (confirm channel; confirm na aaye → 503)
   │ ◀─ 202 { reviewId }                                  │
   │                                                       └── deliver ──▶ 3. parse + validate (Zod)
   │                                                                       4. pending padho; queued nahi? → ack (duplicate)
   │                                                                       5. gradeShortAnswer()  ← LLM, transaction ke BAHAR
   │                                                                       6. tx: lock + status dobara check
   │                                                                          recordReview({ pregraded })  (pending row hatata hai)
   │                                                                       7. commit
   │                                        [events] ◀── 8. publish "grade.completed" (user.<id>)
   │                                                                       9. ack
   │ ◀──────────────────────── grade.completed ──────────────────────────────────────────────────────────────── forward
   │
   │  WebSocket chhoota? UI GET /api/review/result/:reviewId se poll karta hai (1s, 30s tak)
```

Fail hone pe (chapter 07 ka flowchart):

| Kya hua                               | Worker kya kare                                                          | Student ko kya dikhe                      |
| ------------------------------------- | ------------------------------------------------------------------------ | ----------------------------------------- |
| Message toota (Zod fail)              | Seedha parking lot + ack                                                 | (Hona nahi chahiye. Ye bug hai)           |
| LLM timeout / `429` (transient)       | `retryLater()`: nayi copy `jobs.retry` pe, `x-attempt + 1`, confirm, ack | Abhi bhi "grading ho rahi hai"            |
| 3 attempts ke baad bhi fail           | `review_pending.status = 'failed'`, parking lot + ack                    | "Grading nahi ho payi, retry karo" (spec) |
| Permanent error (item delete ho gaya) | `status = 'failed'`, parking lot + ack                                   | Retry option                              |
| Worker baar-baar crash                | Kuch nahi. RabbitMQ delivery limit → DLX → parking lot                   | Polling mein `queued`, phir failed        |

Spec ke shabd: _"After repeated failures the message dead-letters and `review_pending.status = 'failed'`; the UI shows a retry, and no `card_state` change happens (nothing recorded)."_

---

## 5. Worker handler ka sketch

```ts
// SKETCH: apps/worker/src/consumers/grade-short-answer.ts
const MAX_ATTEMPTS = 3;

export async function onGradeShortAnswer(msg: ConsumeMessage, deps: GradeDeps) {
  const attempt = Number(msg.properties.headers?.["x-attempt"] ?? 1);

  // 3. Parse: toota message = permanent
  let job: GradeShortAnswerJob;
  try {
    job = gradeShortAnswerJobSchema.parse(JSON.parse(msg.content.toString()));
  } catch (err) {
    return deps.park(msg, `invalid message: ${String(err)}`);
  }

  try {
    // 4. Duplicate check (sasta, bina lock)
    const pending = await deps.findPendingReview(job.reviewId);
    if (!pending || pending.status !== "queued") return deps.ack(msg);

    // 5. LLM, transaction ke bahar
    const grade = await deps.gradeShortAnswer(pending.item, pending.response);

    // 6-7. Chhota transaction: lock, dobara check, likho
    const result = await deps.commitIfStillQueued(job.reviewId, grade); // recordReview({ pregraded }) andar
    if (result) {
      // 8. Khabar (chhoot bhi jaaye to UI polling sambhal leta hai)
      await deps.publishEvent(`user.${result.userId}`, {
        type: "grade.completed",
        payload: result,
      });
    }
    deps.ack(msg); // 9. sabse aakhir mein
  } catch (err) {
    const outcome = decideOnError(err, attempt, MAX_ATTEMPTS);
    if (outcome.kind === "retry") return deps.retryLater(msg, attempt);
    await deps.markFailed(job.reviewId, outcome.reason); // review_pending.status = 'failed'
    return deps.park(msg, outcome.reason);
  }
}
```

Retry ka faisla ek **pure function** mein rakho, taaki bina RabbitMQ ke test ho sake (revision engine ka scheduler bhi isi soch pe hai):

```ts
// SKETCH
export type ErrorOutcome = { kind: "retry" } | { kind: "fail"; reason: string };

export function decideOnError(err: unknown, attempt: number, maxAttempts: number): ErrorOutcome {
  if (err instanceof PermanentError) return { kind: "fail", reason: err.message };
  if (attempt >= maxAttempts)
    return { kind: "fail", reason: `${attempt} attempts ke baad bhi fail` };
  return { kind: "retry" };
}
```

`deps` (database, LLM, publish functions) bahar se aate hain. Test mein unki jagah nakli functions de sakte ho.

---

## 6. Code kahan rahega (sujhaav)

"Apps patle, packages mein logic" wala niyam (build plan §6):

| Kya                                                                                        | Kahan                                                        | Owner (task-distribution)                                             |
| ------------------------------------------------------------------------------------------ | ------------------------------------------------------------ | --------------------------------------------------------------------- |
| Message schemas (jobs, events)                                                             | `packages/contracts`                                         | Dono (shared)                                                         |
| Connection, `assertTopology()`, `publishJob()`, `publishEvent()`, `retryLater()`, `park()` | Naya `packages/messaging` (sujhaav)                          | Vaibhav                                                               |
| Consumers: ingest, items.generate, grade.short_answer                                      | `apps/worker/src/consumers/`                                 | Vaibhav                                                               |
| `grade.short_answer` publish                                                               | `apps/web` ka `/api/review/answer`                           | Vaibhav                                                               |
| `ingest.requested` publish (upload aur `document.changed` pe)                              | `apps/web` ka upload route (Anurag ki file), `apps/realtime` | Vaibhav (task-distribution Phase 2), Anurag ke saath coordinate karke |
| Events → socket bridge                                                                     | `apps/realtime` (`/events` ke paas)                          | Vaibhav                                                               |

**`packages/messaging` kyun?** Teen apps (web, worker, realtime) RabbitMQ chhoote hain. Topology agar teeno mein alag-alag likhi, to ek din arguments alag honge aur `406 PRECONDITION_FAILED` aayega (chapter 09). Ek package = ek sach. Ye naya package hai, to task-distribution mein jodna padega. Ye faisla tumhara hai.

### Har app ka reconnect tareeka

| App      | Tareeka                                   | Kyun                                                                                   |
| -------- | ----------------------------------------- | -------------------------------------------------------------------------------------- |
| worker   | Crash-only (abhi yahi hai) ya recovery    | Iska kaam hi RabbitMQ hai. Docker restart kaafi hai                                    |
| web      | **Recovery**, ya "connection nahi to 503" | RabbitMQ restart pe poori website nahi girni chahiye (spec: sirf short answers pe 503) |
| realtime | **Recovery**                              | WebSockets chalte rehne chahiye. `setup` mein exclusive queue + binding dobara         |

`apps/worker/src/index.ts` mein connection (`connectWithRetry`) aur crash-on-close pehle se hai. Consumers wahin judenge, aur shutdown ko chapter 09 ke "cancel → in-flight → close" pattern pe badalna hoga.

---

## 7. Testing

**Unit tests** (Vitest, bina RabbitMQ): `decideOnError`, message parsing, attempt header ka logic.

**Integration tests** (asli RabbitMQ): CI mein Postgres ki tarah ek RabbitMQ service container jod sakte ho:

```yaml
# SKETCH: .github/workflows/ci.yml ke kisi job mein
services:
  rabbitmq:
    image: rabbitmq:4-management-alpine
    env:
      RABBITMQ_DEFAULT_USER: app
      RABBITMQ_DEFAULT_PASS: app
    ports:
      - 5672:5672
    options: >-
      --health-cmd "rabbitmq-diagnostics -q ping"
      --health-interval 10s
      --health-timeout 10s
      --health-retries 10
```

Kaunse cases test karne hain (sab is tutorial mein haath se kar chuke ho):

- [ ] Happy path: job → grade → event → queue khaali
- [ ] Transient fail → retry → doosre attempt pe success
- [ ] 3 baar fail → parking lot + `status = 'failed'`
- [ ] Toota message → parking lot, retry nahi
- [ ] Same job do baar → result ek hi baar likha gaya
- [ ] Ack se pehle crash → redelivery → duplicate check ne sambhala
- [ ] Graceful shutdown → haath wala job poora, baaki queue mein

---

## 8. Build order

**Phase 2 (ingestion)**

1. [ ] Contracts: `ingest.requested`, `items.generate`, ingest events (Anurag ke saath)
2. [ ] `packages/messaging`: connection, `assertTopology`, confirm se publish helpers
3. [ ] Worker ka consumer runner: prefetch, `try/catch`, ack / `retryLater` / `park`, graceful shutdown
4. [ ] Ingest consumer: Anurag ka `ingestSource()` bulao, idempotency `sourceId + version` / content hash se
5. [ ] Events bridge: realtime exclusive queue (`user.*`) → user ka socket
6. [ ] Integration test (CI mein RabbitMQ)

**Phase 3 (revision engine)**

7. [ ] `review_pending` table (contract change C-2) + web se confirm ke saath publish + `202`
8. [ ] `grade.short_answer` consumer (upar ka pattern), `markFailed`, parking lot
9. [ ] `GET /api/review/result/:reviewId` polling fallback (spec)
10. [ ] Dashboard/alerts: queue depth, consumers = 0, `jobs.parked` > 0

Har step ke baad dashboard khol ke dekhna. Queues, bindings aur Unacked numbers tumhe batayenge ki code wahi kar raha hai jo tum soch rahe ho.

Agla: [11: Cheat sheet](11-cheatsheet.md)
