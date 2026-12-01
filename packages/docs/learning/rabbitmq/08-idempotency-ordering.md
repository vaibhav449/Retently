# 08: Duplicate messages aur idempotency

Chapter 04 mein humne chuna tha: **ack kaam ke baad**. Iska seedha matlab hai ki kabhi-kabhi ek job **do baar** chalega. Ye bug nahi, design hai. Is chapter mein seekhenge ki code ko aisa kaise banaayein ki do baar chalne se kuch na bigde.

---

## Teen delivery guarantees

| Guarantee         | Matlab                                        | Kaise milta hai                                           |
| ----------------- | --------------------------------------------- | --------------------------------------------------------- |
| **At-most-once**  | Kabhi khoyega, kabhi dobara nahi              | Pehle ack, phir kaam (ya `noAck: true`)                   |
| **At-least-once** | Kabhi nahi khoyega, kabhi dobara aa sakta hai | Kaam ke baad ack + confirms + durability (humara tareeka) |
| **Exactly-once**  | Hamesha bilkul ek baar                        | Network pe **sach mein possible nahi**                    |

### Exactly-once kyun nahi ho sakta?

Socho worker ne kaam kiya, DB mein likha, aur ack bheja. Ack raaste mein kho gaya (network toota). Ab RabbitMQ ke paas do raaste hain:

- Maan le ki kaam ho gaya, jabki ho sakta hai na hua ho. Ye at-most-once hai.
- Dobara bheje, jabki ho sakta hai ho chuka ho. Ye at-least-once hai.

RabbitMQ ke paas jaanne ka koi tareeka nahi ki kaam hua ya nahi. Isliye "exactly-once" ka asli matlab hota hai **"at-least-once delivery + idempotent processing"**. Yaani message kitni bhi baar aaye, **asar ek hi baar** ho.

---

## Duplicates kahan se aate hain

```
1) Worker ne kaam kiya, ack se pehle crash
   worker: [DB commit ✓] ──✗ crash──  (ack nahi gaya)
   RabbitMQ: "ack nahi aaya" → doosre worker ko dobara  → KAAM DO BAAR

2) Producer ka confirm kho gaya
   web: publish ──▶ RabbitMQ (mil gaya, confirm bheja) ──✗── confirm raaste mein gaya
   web: "confirm nahi aaya, dobara bhejta hoon" ──▶ RabbitMQ   → MESSAGE DO BAAR

3) User ne do baar click kiya / browser ne request dobara bheji
   web: do alag publish  → JOB DO BAAR
```

Chapter 04 mein `REDELIVERED` wala output asli mein case 1 hi tha.

> **Galatfahmi:** "Main `messageId` set kar deta hoon, RabbitMQ duplicate hata dega." **Nahi.** RabbitMQ `messageId` ko dekhta tak nahi. Woh sirf tumhare code ke liye hai (tracing, logs, aur duplicate check jo **tum** karoge).

---

## Idempotency: "dobara karne se kuch na badle"

| Idempotent (safe)                                        | Idempotent nahi (khatarnak) |
| -------------------------------------------------------- | --------------------------- |
| Lift ka button: 5 baar dabao, lift ek hi baar aayegi     | "Balance mein ₹100 jodo"    |
| "Balance ₹500 **set** karo"                              | "Ek naya row insert karo"   |
| "Review rev-42 ka result likho (agar pehle se nahi hai)" | "Review ka result likho"    |

Har job handler ko left column jaisa banana hai. Teen tareeke hain.

### Tareeka A: natural key + unique constraint

Kaam ka ek **natural unique pehchaan** dhoondho aur database ko duplicate rokne do:

```sql
-- items table pe: ek chunk ke content hash se ek hi item set
CREATE UNIQUE INDEX items_chunk_hash ON items (source_chunk_id, content_hash);

INSERT INTO items (...) VALUES (...)
ON CONFLICT (source_chunk_id, content_hash) DO NOTHING;   -- dobara aaya? chupchaap kuch mat karo
```

Build plan mein ingestion ka yahi plan hai: _"The content hash makes redelivery idempotent."_

### Tareeka B: state check, same transaction mein (revision engine wala)

Revision engine ka spec (`05-review-pipeline.md` §8.3): _"Redelivery is safe: `review_id` is the idempotency key."_ Har short-answer submission ka ek `review_pending` row hai, jiska `status` hai `queued`. Worker:

```ts
// SKETCH: asli tables Phase 3 mein banengi. Ye sirf soch dikhata hai.
async function handleGradeShortAnswer(job: { reviewId: string }) {
  // 1. Sasta check, bina lock: pehle hi ho chuka?
  const pending = await db.findPendingReview(job.reviewId);
  if (!pending || pending.status !== "queued") {
    return; // duplicate (ya fail mark ho chuka): kuch mat karo
  }

  // 2. Mehnga kaam transaction ke BAHAR: LLM call mein 1 se 20 second lag sakte hain
  const grade = await gradeShortAnswer(pending.item, pending.response);

  // 3. Likhna: chhota transaction, row lock ke saath, status DOBARA check
  await db.transaction(async (tx) => {
    const fresh = await tx.query(
      "SELECT status FROM review_pending WHERE review_id = $1 FOR UPDATE",
      [job.reviewId],
    );
    if (!fresh || fresh.status !== "queued") {
      return; // beech mein kisi aur copy ne kar diya
    }
    await recordReview(tx, { ...pending, pregraded: grade }); // result + review_log
    // spec ke hisaab se recordReview usi transaction mein review_pending ka row hata deta hai
  });
}
// transaction commit hone ke BAAD hi ch.ack(msg)
```

Chaar baatein dhyan se:

1. **Step 1 ka check akela kaafi nahi.** Do workers ek saath check karke dono "queued" dekh sakte hain (duplicate ki do copies kabhi-kabhi **do workers ko ek saath** milti hain). Isliye step 3 mein **lock ke saath dobara** check hai. Step 1 bas zyada tar duplicates ko sasta mein rok deta hai.
2. **`FOR UPDATE`** (row lock): do copies ek saath step 3 pe pahunchi, to lock unhe ek line mein khada karta hai. Pehla likhega. Doosra jab lock paayega tab tak row hat chuka hoga, to woh kuch nahi likhega.
3. **LLM call transaction ke bahar.** Transaction ke andar 20 second ka intezaar matlab 20 second tak row lock aur database connection pakde rehna. Transaction chhote rakho, sirf likhne ke liye.
4. **Ack hamesha commit ke baad.**

> Ek hissa phir bhi do baar ho sakta hai: **LLM call**. Database ne result do baar nahi likhne diya, lekin LLM ka bill do baar ban sakta hai. Ye kabhi-kabhi hota hai, aur zyada tar systems ye kharcha maan lete hain. Bahut mehnga ho to LLM result ko bhi `review_id` ke saath cache kar sakte ho. Spec isi wajah se kehta hai ki short answer **hamesha** async ho (D-12): sync aur async ka mix LLM ko do baar bill kar sakta tha.

### Tareeka C: "processed messages" table

Jab natural key na mile, to har message ko ek id do (`messageId`, ya payload mein `jobId`), aur kaam ke saath **usi transaction** mein use ek table mein likho:

```sql
CREATE TABLE processed_jobs (job_id text PRIMARY KEY, processed_at timestamptz NOT NULL DEFAULT now());

BEGIN;
  INSERT INTO processed_jobs (job_id) VALUES ($1);   -- duplicate? yahin unique error → ROLLBACK → ack
  -- ... asli kaam ...
COMMIT;
```

---

## Ordering: messages kis order mein aayenge?

Queue FIFO hai (pehle aaya, pehle gaya), lekin **sirf tab** jab:

- ek hi consumer ho, **aur**
- koi retry/requeue na ho

Asli zindagi mein dono cheezein hoti hain:

```
queue: [rev-1] [rev-2] [rev-3]

worker A: rev-1 ──fail──▶ waiting room (2s)
worker B: rev-2 ✓   rev-3 ✓
          ...2s baad...
worker A: rev-1 ✓                       → khatam hone ka order: 2, 3, 1
```

**Niyam: order pe bharosa mat karo.** Har message apne aap mein poora ho, aur kis order mein process ho isse farak na pade.

Kahan farak padta hai? Jaise ek note ke do `document.changed` events: version 3 pehle process hua, version 2 baad mein. Version 2 wala job purana data na likh de, iske liye message mein **version** bhejo aur check karo:

```ts
// SKETCH
if (job.version <= source.lastIngestedVersion) {
  return; // purana event hai, naya pehle hi ho chuka. Ack karke chhod do
}
```

Sach mein strict order chahiye (bahut kam hota hai) to quorum queue pe `"x-single-active-consumer": true` set kar sakte ho. Tab ek waqt pe sirf ek consumer ko messages milte hain, baaki standby rehte hain. Iske saath speed ka fayda chala jaata hai.

---

## Khud socho

<details>
<summary>1. Ingestion job (`ingest.requested`) ke liye idempotency key kya hogi?</summary>

`sourceId` + `version` (ya content hash). Same source ka same version dobara aaye to skip. Naya version aaye to sirf badle hue chunks process karo. Ye build plan ka "incremental re-ingestion" hi hai.

</details>

<details>
<summary>2. Worker ne grade likha, commit hua, phir `grade.completed` event publish karne se pehle crash. Kya hoga?</summary>

Message ack nahi hua tha, to dobara aayega. Duplicate check (status ab `queued` nahi) usko skip karega. Lekin event kabhi nahi gaya, to student ko WebSocket pe khabar nahi mili. Spec ka fallback isi ke liye hai: UI `GET /api/review/result/:id` se poll karta hai. Isse bhi pakka tareeka "outbox pattern" hai: event ko pehle DB mein likho (same transaction), phir alag process use publish kare. Abhi zaroori nahi.

</details>

<details>
<summary>3. Email reminder job ko idempotent kaise banaoge?</summary>

`(user_id, date)` ka unique record "reminder sent" table mein. Email bhejne se pehle insert karo. Unique error aaye to email mat bhejo. (Email bhejna aur DB likhna ek transaction mein nahi ho sakte, to bahut rare case mein crash pe ek email chhoot ya do baar ja sakti hai. Reminder ke liye ye theek hai.)

</details>

Agla chapter: [09: Production ki aadatein](09-production-habits.md)
