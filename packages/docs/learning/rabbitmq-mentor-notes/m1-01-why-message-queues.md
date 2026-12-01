# Module 1, Lesson 1: Why Do We Need Message Queues?

> **Status:** ✅ `confident` (quiz ke answers nahi diye the; uska ek carry-over sawal Lesson 2 ke quiz mein hai)

---

## A. Problem Statement

Ek program doosre program ko kaise bulata hai? Aam tareeka hai **direct call**, jaise HTTP request. Chhote system mein yeh theek chalta hai. Problem tab shuru hoti hai jab ek request ke andar bahut saare, slow, ya failure-prone kaam ghus jaate hain.

Example: user ne order place kiya. Ab karna hai:

1. Order save karna
2. Payment charge karna
3. Confirmation email bhejna
4. Inventory update karna
5. Analytics update karna

Agar yeh **saare ek hi HTTP request ke andar** chalaoge, to user ko response tab milega jab **sabse slow step bhi khatam** ho jaaye. Aur ek step fail hua to poori request fail.

## B. Intuition: Restaurant ki Kitchen

**Bina queue:** waiter order lekar kitchen mein jaata hai aur **wahin khada rehta hai** jab tak dish ban na jaaye. Is beech koi aur customer ka order nahi leta. Chef so gaya to waiter bhi atka hua hai.

**Queue ke saath:** waiter order ki **parchi (slip)** ticket rail par laga deta hai aur turant wapas customers ke paas chala jaata hai. Chef apni speed se parchiyan uthata hai. Rush ho to parchiyan rail par jama hoti rehti hain, kuch kharab nahi hota.

| Restaurant  | Software                             |
| ----------- | ------------------------------------ |
| Waiter      | Jo kaam _maangta_ hai (web API)      |
| Parchi      | Message ("order #42 ka email bhejo") |
| Ticket rail | Queue (buffer)                       |
| Chef        | Jo kaam _karta_ hai (worker)         |

Formal naam (producer, consumer, broker) aage ke lessons mein. Abhi sirf **idea**: kaam maangne wale aur kaam karne wale ke beech ek **buffer** rakh do.

## C. Technical Explanation

### Synchronous communication

Caller request bhejta hai aur **block** ho jaata hai (rukta hai) jab tak jawab na aaye. Isse 4 problems aati hain:

| Problem                     | Matlab                                              | Order example                                                           |
| --------------------------- | --------------------------------------------------- | ----------------------------------------------------------------------- |
| **Latency add up hoti hai** | Total time = saare steps ka jod                     | 130 + 800 + 700 + 200 + 300 = **~2.1 sec**                              |
| **Failure coupling**        | Ek step fail → poori request fail                   | Email provider down hai to _order_ fail ho jaata hai                    |
| **Time coupling**           | Dono sides ko _ek hi waqt_ par zinda hona padta hai | Analytics service restart ho rahi hai to order atak gaya                |
| **Speed coupling**          | Fast producer slow consumer ko daba deta hai        | Sale mein 1000 req/sec aayi, inventory service 100/sec handle karti hai |

Availability ka bhi ek hidden math hai: teen services serial mein hain aur har ek 99.9% available hai, to total ≈ 0.999³ ≈ **99.7%**. Jitni zyada services ek request chain mein, utni kam reliability.

### Asynchronous communication

Caller kaam ki **description** ek jagah chhod deta hai aur turant aage badh jaata hai. Kaam baad mein, kisi aur ke zariye hota hai.

**Background job** = aisa kaam jo user ki request ke _bahar_ chalta hai. User ko result turant nahi chahiye, ya chahiye bhi to baad mein notification se.

Kaam kam nahi hua, **user ko dikhne wala wait** kam hua. Kaam ko do hisso mein baanto:

- **Critical path:** jo user ko abhi chahiye (payment ka result)
- **Background:** jo baad mein ho sakta hai (email, analytics)

Async ki **price** bhi hoti hai:

- System complex hota hai
- Naya infra chalana padta hai
- Result turant nahi milta (user ko "processing..." dikhana padta hai)
- Debugging mushkil hoti hai, kyunki error ab user ke saamne nahi, background mein aata hai

## D. Visual Explanation

**Synchronous: user poora time wait karta hai**

```mermaid
sequenceDiagram
    participant U as User
    participant API as Order API
    participant Pay as Payment
    participant Mail as Email Provider
    participant Inv as Inventory
    participant An as Analytics

    U->>API: POST /orders
    API->>API: validate + DB save (130ms)
    API->>Pay: charge (800ms)
    Pay-->>API: ok
    API->>Mail: send email (700ms)
    Mail-->>API: ok
    API->>Inv: update stock (200ms)
    Inv-->>API: ok
    API->>An: track event (300ms)
    An-->>API: ok
    API-->>U: 201 Created (~2.1 sec)
```

**Asynchronous: critical kaam ke baad user free**

```mermaid
sequenceDiagram
    participant U as User
    participant API as Order API
    participant Pay as Payment
    participant Q as Queue (buffer)
    participant W as Background Worker

    U->>API: POST /orders
    API->>API: validate + save (130ms)
    API->>Pay: charge (800ms)
    Pay-->>API: ok
    API->>Q: "order 42: email, stock, analytics karo"
    API-->>U: 201 Created (~0.95 sec)
    Note over U,API: user ab free hai
    Q->>W: job deliver
    W->>W: email + inventory + analytics (apni speed se)
```

**Speed coupling: buffer ka kaam**

```
Bina buffer (direct call):
  1000 req/sec ───────────────▶ [ Service: 100/sec ]
                                   💥 overload → timeouts → crash

Buffer ke saath:
  1000 req/sec ──▶ [ ▓▓▓▓▓▓▓▓▓▓▓▓▓ waiting line ] ──▶ [ Service: 100/sec ]
                    (line lambi hoti hai, par kuch crash nahi hota,
                     rush khatam hone par line khali ho jaati hai)
```

## E. Practical Example

Sabse khatarnak sync failure:

> Payment **successful** ho gaya. Phir email provider 5 minute ke liye down hai. `await emailProvider.send()` fail hota hai. API user ko **500 error** deti hai.
>
> User sochta hai "order nahi hua" aur dobara click karta hai. Ab **payment dobara charge ho sakta hai.**

Yeh bad luck nahi, **design problem** hai. Email _non-critical_ kaam tha, par usne critical kaam ko tod diya.

```ts
// ❌ Sync (pseudo-code)
app.post("/orders", async (req, res) => {
  const order = await saveOrder(req.body);
  await paymentGateway.charge(order); // user ko yeh result chahiye ✅
  await emailProvider.send(order); // iska wait user kyun kare?
  await inventory.decrement(order);
  await analytics.track(order);
  res.status(201).json(order);
});

// ✅ Async (pseudo-code; enqueue() abhi define nahi kar rahe)
app.post("/orders", async (req, res) => {
  const order = await saveOrder(req.body);
  await paymentGateway.charge(order);
  await enqueue("order.placed", { orderId: order.id }); // sirf "parchi" likhi
  res.status(201).json(order);
});
```

Design-judgement: **inventory** ko background mein daalna sahi hai ya nahi, yeh business decide karta hai. Overselling ka risk ho to use critical path mein rakhna pad sakta hai. "Sab kuch async" kabhi jawab nahi hota.

## F. Connection to Your Project

### Jahan yeh concept lagu nahi hota: `/review`

`POST /api/review/answer` ko queue mein daalna **galat** hoga:

- Student ko reveal (correct/wrong, citation, next due date) **turant** chahiye. Yeh critical path hai.
- Poora kaam ek fast DB transaction hai ([recordReview.ts:69](../../../revision/src/record/recordReview.ts#L69)), koi slow external dependency nahi.
- Reliability pehle se handled hai: advisory lock aur idempotent replay ([L74-93](../../../revision/src/record/recordReview.ts#L74-L93)).

### Jahan lagu hota hai: PDF ingestion (planned, code mein nahi)

**Agar sync banate:**

```mermaid
sequenceDiagram
    participant B as Browser
    participant W as apps/web
    participant L as LLM API

    B->>W: upload 100-page PDF
    W->>W: parse → chunk → embed
    W->>L: hundreds of calls (minutes)
    L-->>W: items
    W-->>B: 200 OK ❌ (ya timeout)
```

**Docs ka planned design** ([build-plan.md:77-102](../../build-plan.md#L77-L102)):

```mermaid
sequenceDiagram
    participant B as Browser
    participant W as apps/web
    participant MQ as RabbitMQ
    participant K as apps/worker
    participant R as apps/realtime

    B->>W: upload PDF
    W->>W: save file + Source row
    W->>MQ: publish ingest.requested
    W-->>B: 202 Accepted (turant)
    MQ->>K: deliver job
    K->>K: parse, chunk, LLM calls + retries
    K->>MQ: publish ingest.completed
    MQ->>R: deliver event
    R-->>B: WS /events {type: "ingest.completed"}
```

(`jobs`, `events` jaise words Module 2 mein clear honge.)

| Aaj ke code mein                                                                                                | Kya badlega                                               |
| --------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------- |
| Worker sirf connect karta hai                                                                                   | Worker jobs **consume** karega                            |
| Sirf worker ke paas `amqplib` hai ([package.json:15](../../../../apps/worker/package.json#L15))                 | `web` (aur shayad `realtime`) bhi publish/consume karenge |
| `ingest.completed` sirf ek fixture hai ([fixtures/index.ts:208](../../../contracts/src/fixtures/index.ts#L208)) | Worker use sach mein produce karega                       |
| `ReviewPending` table bina use ke padi hai ([schema.prisma:304](../../../db/prisma/schema.prisma#L304))         | Short-answer grading job usse jud sakti hai               |

Honest sawal jo aage tolenge: ingestion ke liye queue chahiye, yeh almost pakka hai. Par **RabbitMQ hi kyun**, DB-backed jobs table kyun nahi? Iska jawab Module 5-6 tak achhe se milega.

## G. Common Mistakes

1. **"Async = faster."** Nahi. Total kaam utna hi hai (2.1s ka 2.1s). Sirf _user ka wait_ kam hua. Throughput aur latency alag cheezein hain.
2. **"Sab kuch queue mein daal do."** Jis cheez ka result user ko abhi chahiye (payment, `/review` reveal), woh sync hi rehni chahiye.
3. **Same process ke andar "fire-and-forget" ko queue samajhna.** Route mein `void doWork()` ya `setTimeout` background job _lagta_ hai, par server crash/restart hua to kaam **hamesha ke liye gaya**. Real queue message ko process ke bahar rakhti hai.
4. **"Queue laga di to reliability free mil gayi."** Nahi. Reliability ack, persistence aur retries se aati hai (Module 5).
5. **Error handling bhool jaana.** Async mein error user ko turant nahi dikhta. Status ya notification ka plan chahiye (jaise planned `ingest.failed` event).

## H. Knowledge Check

1. Sync aur async communication ka fark kya hai? Async karne se _total kaam_ kam hota hai ya _user ka wait_? Kyun?
2. Order flow mein payment ho gaya, email provider 5 minute down hai. (a) Sync design mein kya hoga, payment ka kya risk? (b) Async design mein kya hoga?
3. Sync ya background, aur kyun? (a) `/review` mein MCQ ka correct/wrong reveal (b) 100-page PDF ingestion (c) LLM se short-answer grading (yahan sochna: grading hone tak user ko kya dikhaoge?)
4. Async design ki do _costs_ batao jo sync mein nahi hoti.

---

**Same topic ka doosra take (existing notes):** [`../rabbitmq/01-queue-kyun-chahiye.md`](../rabbitmq/01-queue-kyun-chahiye.md)
