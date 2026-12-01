# Module 1, Lesson 4: Publish-Subscribe aur Event-Driven Architecture

> **Status:** ✅ Aage badh gaye (quiz ke answers nahi diye; sawal Module 1 assessment mein merge hain)
> **Pichla lesson:** [m1-03-producers-consumers-point-to-point.md](m1-03-producers-consumers-point-to-point.md) · **Agla:** [m1-05-why-rabbitmq-and-module-1-revision.md](m1-05-why-rabbitmq-and-module-1-revision.md)

Lesson 3 mein ek message **ek** consumer ko jaata tha (point-to-point). Ab dusra pattern: ek message **kai logon ko, har ek ko apni copy** (publish-subscribe). Aur uske upar bani design style: **event-driven architecture**.

---

## A. Problem Statement

Order place hua. Ab teen alag services ko iski khabar chahiye: Email, Inventory, Analytics. **Teeno ko apni-apni copy chahiye.**

Point-to-point se do koshish karo:

1. **Teeno ek hi queue par baitha do.** Lesson 3 ke hisaab se wo _compete_ karenge. Message Email ko mila to Inventory ko nahi milega. Inventory update gayab. ❌
2. **Producer teen alag queues mein teen baar bheje.** Chalega, par ab producer ko _pata hona chahiye_ ki kaun-kaun sunta hai. Kal "loyalty points" service aayi to **order service ka code badlo.** Coupling wapas aa gayi, jo hum queue se hatana chahte the. ❌

Chahiye: producer **ek baar** bole "order place hua", aur jisko bhi dilchaspi hai, use apni copy mil jaaye. Yehi hai **publish-subscribe**.

## B. Intuition: Akhbaar ki Subscription

Akhbaar wala ek edition chhapta hai. Jitne subscribers, utni copies. Har subscriber ke ghar ka apna **letterbox** hai. Tum ghar par nahi ho to akhbaar tumhare letterbox mein rukta hai, doosre ka akhbaar tumhare letterbox mein nahi aata.

| Akhbaar                     | Messaging                        |
| --------------------------- | -------------------------------- |
| Akhbaar ka publisher        | **Publisher**                    |
| Ek edition                  | **Event/Message**                |
| Subscriber                  | **Subscriber** (alag service)    |
| Har subscriber ka letterbox | **Har subscriber ki apni queue** |

Pichle lesson se fark:

|                                | Point-to-point (restaurant ki parchi) | Pub/Sub (akhbaar)               |
| ------------------------------ | ------------------------------------- | ------------------------------- |
| Ek message kitno ko?           | **Ek** consumer ko                    | **Har** subscriber ko apni copy |
| Publisher ko receiver ka pata? | Nahi                                  | Nahi                            |
| Typical use                    | "Ye kaam karo"                        | "Ye ho gaya"                    |

## C. Technical Explanation

### 1. Publish-Subscribe

Publisher message publish karta hai. Broker uski **copy har interested subscriber** tak pahunchata hai. Official tutorial ke words mein: ek message ko kai recipients tak pahunchana "known as publish/subscribe", aur har running receiver ko har message ki copy milti hai.

Publisher ko **na subscribers ki list** pata hai, na ye ki koi hai bhi ya nahi.

### 2. RabbitMQ mein ye kaise hota hai (preview, detail Module 2 aur 4 mein)

Lesson 2 mein maine kaha tha ki producer aur queue ke beech ek **exchange** hota hai. Pub/sub mein yehi kaam aata hai. Official tutorial: _"the producer can only send messages to an exchange."_ Exchange wo hai jo message ko aage **route** karta hai.

Pub/sub ka sabse simple exchange **fanout** hai, jo, docs ke words mein, _"just broadcasts all the messages it receives to all the queues it knows."_

Matlab RabbitMQ mein pub/sub = **exchange + har subscriber ki apni queue.**

```
Publisher ──▶ [ Exchange ] ──copy──▶ Queue "email"      ──▶ Email service
                    │      ──copy──▶ Queue "inventory"  ──▶ Inventory service
                    └──────copy──▶ Queue "analytics"  ──▶ Analytics service
```

### 3. Pub/sub aur point-to-point saath kaam karte hain

Ye sabse zaroori insight hai. **Har subscriber service ki ek queue**, aur us queue par **us service ke kai instances compete** karte hain (Lesson 3).

```
                     ┌─▶ Queue "email" ──┬─▶ email-worker #1   ← in dono mein
Publisher ─▶ Exchange│                   └─▶ email-worker #2     message baant jaata hai
                     └─▶ Queue "analytics" ──▶ analytics-worker
```

Ek event ki **ek copy Email service ko**, aur Email service ke andar wo copy **ek hi worker** process karta hai. Yaani:

- Services ke **beech** → pub/sub (har ko copy)
- Ek service ke **andar** → point-to-point (kaam baant lo)

### 4. Subscriber offline ho to?

Agar subscriber ki queue exist karti hai, to broker messages us queue mein rakhta hai jab tak subscriber wapas na aaye. Analytics 1 ghanta down ho to uski queue 1 ghante ke events jama karti rehti hai, **baaki services ko koi farak nahi padta.** Ye pub/sub ka **fault isolation** hai.

Do gotchas (docs se):

- **Bound queue nahi hai to message discard.** Docs: _"The messages will be lost if no queue is bound to the exchange yet."_ Naya subscriber **purane events nahi dekhta**, sirf queue bind hone ke baad ke events milte hain.
- Tutorial mein queue **exclusive** hoti hai, jo connection band hote hi **delete** ho jaati hai. Logging example ke liye theek hai, par real service ke liye galat: restart ke beech ke events lost. Real services ke liye **naam wali, durable queue** chahiye (Module 5).

### 5. Event-driven architecture (EDA)

EDA ek **design style** hai: services "kya ho gaya" ke **events** publish karti hain, aur doosri services unpar **react** karti hain. Koi kisi ko seedha nahi bulata.

**Command vs Event** (ye farak sabse zaroori hai):

|                           | **Command**                            | **Event**                                      |
| ------------------------- | -------------------------------------- | ---------------------------------------------- |
| Matlab                    | "Ye karo"                              | "Ye ho gaya"                                   |
| Naam ka style             | Hukm: `items.generate`, `resize.image` | Past tense: `order.placed`, `ingest.completed` |
| Handler                   | **Exactly ek** (kisi ko karna hi hai)  | **Zero ya zyada** (jo chahe)                   |
| Pattern                   | Point-to-point                         | Pub/sub                                        |
| Sender ko result chahiye? | Haan, kaam hona chahiye                | Nahi, sender ko parwah nahi                    |

Event ek **fact** hai, jo hamesha ke liye sach hai ("order #42 place hua"), isliye past tense mein likhte hain.

**Thin vs fat events:**

- **Thin:** `{ "order_id": "ord_42" }`. Subscriber baaki data DB se padhta hai. Lesson 2 ka "ID bhejo, data nahi" rule yahin lagta hai. Default yahi rakho.
- **Fat:** poora data event mein. Tab useful hai jab subscriber ke paas DB access na ho. Par event bada aur stale ho sakta hai.

**EDA ke fayde:**

- **Loose coupling:** publisher subscribers ko nahi jaanta
- **Extensibility:** naya subscriber jodo, publisher ka ek line change nahi
- **Fault isolation:** ek subscriber down hai to baaki chalte hain

**EDA ki costs (honest):**

- **Flow samajhna mushkil:** "order place hone par kya-kya hota hai?" ka jawab ab kisi ek file mein nahi, kai services mein bikhra hai
- **Eventual consistency:** subscriber thodi der baad update hota hai
- **Duplicates aur order:** events dobara aa sakte hain, aage-peeche bhi (Module 8)
- **Contract badalna mushkil:** event ka shape badla to saare subscribers prabhavit
- **Debugging:** error kisi aur service mein, kisi aur waqt hota hai

EDA ka matlab "sab kuch event bana do" **nahi** hai. Jahan **strong consistency** chahiye (ek DB transaction mein do cheezein saath badalni hon), wahan events mat todo.

Aur EDA ≠ RabbitMQ. Ye ek design style hai. RabbitMQ sirf ek tareeka hai ise implement karne ka.

## D. Visual Explanation

### 1. Point-to-point vs Pub/Sub

```mermaid
flowchart LR
    subgraph PTP["Point-to-point (Lesson 3)"]
        P1["Producer"] --> Q1[("ek queue")]
        Q1 -->|"m1"| W1["Worker 1"]
        Q1 -->|"m2"| W2["Worker 2"]
    end
    subgraph PS["Publish-Subscribe"]
        P2["Publisher"] --> X{{"exchange<br/>(copy karta hai)"}}
        X --> QA[("queue: email")] --> SA["Email service"]
        X --> QB[("queue: inventory")] --> SB["Inventory service"]
        X --> QC[("queue: analytics")] --> SC["Analytics service"]
    end
```

Left mein m1 **ya** Worker 1 ko jaata hai **ya** Worker 2 ko. Right mein har event **teeno** ko jaata hai.

### 2. Ek subscriber down ho to

```mermaid
sequenceDiagram
    participant P as Order Service
    participant B as Broker
    participant E as Email
    participant A as Analytics

    P->>B: publish "order.placed" (sirf EK baar)
    B->>E: copy 1 deliver
    B-->>A: copy 2 queue mein ruki hai
    Note over A: Analytics down hai
    E->>B: ack (email ho gaya)
    P-->>P: order service ko koi farak nahi
    Note over A: baad mein wapas aaya
    B->>A: copy 2 deliver
    A->>B: ack
```

### 3. Naya subscriber add karna

```
Pehle (tight coupling):                    Baad (pub/sub):
  order service ka code:                     order service ka code:
    await email.send(order)                    await publishEvent("order.placed", {...})
    await inventory.dec(order)                 // bas. Kaun sunta hai, pata nahi.
    await analytics.track(order)
    await loyalty.add(order)  ← NAYA           Loyalty service: apni queue bind kar
    (har naye subscriber par                   Order service mein change = ZERO
     ye file badalni padegi)
```

## E. Practical Example

`order.placed` event (thin):

```json
{
  "type": "order.placed",
  "event_id": "evt_9f2c",
  "occurred_at": "2026-10-31T10:00:00Z",
  "order_id": "ord_42"
}
```

- `type` se pata chalta hai event kya hai
- `occurred_at` batata hai ye _kab_ hua
- `event_id` aage kaam aayega: subscriber duplicate event pehchanne ke liye (idempotency, Module 8)
- `order_id` ek reference hai, poora order nahi (thin)

Ab socho 3 mahine baad product team bolti hai: "loyalty points chahiye". Loyalty service ek nayi queue banati hai, exchange se bind karti hai, aur `order.placed` sunna shuru kar deti hai. **Order service ko pata hi nahi chalta.** Yehi pub/sub ki asli taakat hai.

## F. Connection to Your Project

### Aaj repo mein pub/sub nahi hai

[`apps/realtime/src/server.ts`](../../../../apps/realtime/src/server.ts#L80) mein `send(ws, { type: "connected", ... })` jaisi messages hain, par wo ek socket par request/response hain, pub/sub nahi. Na RabbitMQ events hain, na subscribers.

### Docs ka design pehle se commands aur events alag karta hai

Planned design mein do alag exchanges hain: **`jobs`** aur **`events`** ([build-plan.md:96-97](../../build-plan.md#L96-L97)). Ye bilkul command/event ka farak hai:

| Name                                                   | Command ya Event?                                                      | Handler                               | Pattern         |
| ------------------------------------------------------ | ---------------------------------------------------------------------- | ------------------------------------- | --------------- |
| `ingest.requested`                                     | **Command** (naam past tense jaisa hai, par matlab "isko ingest karo") | Exactly ek worker                     | Point-to-point  |
| `items.generate`                                       | **Command**                                                            | Exactly ek worker                     | Point-to-point  |
| `grade.short_answer`                                   | **Command**                                                            | Exactly ek worker                     | Point-to-point  |
| `ingest.completed`, `ingest.failed`, `grade.completed` | **Event**                                                              | Realtime (aur future mein shayad aur) | Pub/sub-capable |
| `document.changed`                                     | **Event** (editor side se)                                             | Aaj sirf ingestion                    | Pub/sub-capable |

Naam se confuse mat ho. `ingest.requested` past tense mein hai, par uska kaam command ka hai: agar koi na sune to ingestion hoga hi nahi. Test: **"Agar koi na sune, to kya kaam rukega?"** Haan → command. Nahi → event. Naming par Module 10 mein design-level baat karenge.

### Pub/sub abhi kahan genuine nahi hai (honest)

`document.changed` ([task-distribution.md:210](../../task-distribution.md#L210)) ka sirf **ek hi subscriber** hai: ingestion, jo `ingest.requested` publish karta hai ([L220](../../task-distribution.md#L220)). Docs mein mujhe koi doosra interested subscriber nahi mila (jaise search index ya cache invalidation). Phase 1 mein to ye hand-off ek **direct call** hai ([task-distribution.md:112](../../task-distribution.md#L112)). **Ek subscriber hone par pub/sub overkill ho sakta hai.**

Ek achhi baat: is event ka shape pehle se **thin** hai, `document.changed { document_id, version }` ([build-plan.md:176](../../build-plan.md#L176)). Poora document event mein nahi, sirf ID aur version. Subscriber `documents.content_md` DB se padhega. Ye wahi "ID bhejo, data nahi" rule hai. Wo tab kaam aayega jab doosra interested party aaye. Abhi isse force nahi kar raha.

### Jahan pub/sub genuine ho sakta hai: kai `realtime` instances

Lesson 3 ke end mein ek sawal chhoda tha. `ingest.completed` user ke browser tak pahunchana hai. Aaj prod compose mein **ek hi `realtime` service** hai ([compose.prod.yml:47-51](../../../../deploy/compose.prod.yml#L47-L51)), to ek queue kaafi hai.

Par maan lo kal `realtime` ke 2 instances chalein. User X ka socket kis instance par hai, ye worker ko nahi pata. To event **dono instances ko** chahiye (har instance ki apni queue, yaani pub/sub), aur jis ke paas X ka socket hai wo forward kare. Ye ek real pub/sub use case hai, **par sirf scale karne par.** Abhi nahi.

### Jahan events _nahi_ todne chahiye: `recordReview`

[`recordReview`](../../../revision/src/record/recordReview.ts#L69) ek hi DB transaction mein `review_log` aur `card_state` dono likhta hai. Socho agar `card_state` ka update ek subscriber bana do:

- Student ko reveal mein `next_due_at` **turant** chahiye ([answer.ts:104](../../../revision/src/review/answer.ts#L104)). Subscriber ke update hone tak wo purani ya missing value dekhta.
- Do tables ke beech **inconsistency ka window** aa jaata, aur wo bhi sirf isliye ki "event-driven" lagta hai.

Yaha ek transaction hi sahi hai. EDA har jagah nahi lagta.

## G. Common Mistakes

1. **Do alag services ko ek hi queue par baithana** aur pub/sub ki ummeed karna. Wo compete karenge, copy nahi milegi. **Har service ki apni queue.**
2. **Subscriber ki queue pehle bind na karna.** Bound queue nahi to message discard. Naya subscriber purane events nahi dekhta, aur "replay" classic queues mein nahi hota.
3. **Production service ke liye temporary/exclusive queue** use karna (tutorial se copy karke). Service restart ke beech ke events lost. Named, durable queue chahiye.
4. **Command ko event bana dena.** `ingest.requested` ko pub/sub bana diya aur do services ne sun liya, to kaam **do baar** hoga.
5. **Sab kuch event bana dena**, jahan transaction chahiye wahan bhi (jaise upar `recordReview`).
6. **Event ka shape lapravahi se badalna.** Kai subscribers ho sakte hain, contract badalna ek breaking change hai. Isliye events ke schema bhi `packages/contracts` jaisi jagah par Zod mein rakhne chahiye.

## H. Knowledge Check

1. Point-to-point aur pub/sub ka fark ek line mein batao. Dono ka ek-ek example do (kisi bhi project se).
2. In chaaron ko **command ya event** mein classify karo aur ek line mein kyun batao: `ingest.requested`, `ingest.completed`, `items.generate`, `document.changed`. (Test: "agar koi na sune to kya kaam rukega?")
3. **Scenario:** `order.placed` par Email, Inventory aur Analytics subscribed hain. Analytics 1 ghante ke liye down ho jaata hai. (a) Order service aur Email ka kya hoga? (b) Analytics ke 1 ghante ke events ka kya hoga? (c) Ek naya subscriber "Loyalty" aaj add hua. Kya use pichle hafte ke orders ke events milenge?
4. **Design sawal:** `recordReview` mein `review_log` aur `card_state` ka update kya event-driven banana chahiye? Haan ya na, aur kyun.

> Lesson 1-3 ke pending quiz sawal maine ab aage carry nahi kiye. Module 1 ke end mein (Lesson 5 ke baad) ek **revision sheet** hogi jisme ye sab ek saath poochunga.

---

## Doubts (tumhare sawal)

### Q: Jo service subscribe nahi hui, kya use bhi message jaata hai?

**Nahi.** Message sirf unhi ko jaata hai jinki **queue exchange se bound hai**.

RabbitMQ mein "subscribe karna" ka matlab hi ye hai: service **apni queue banati hai aur use exchange se bind karti hai.** Exchange ko services ka pata nahi hota, use sirf **bindings** pata hoti hain (kaunsi queues jude hain).

```
Publisher ──▶ [ Exchange ] ──▶ Queue "email"      ──▶ Email service      ✅ bound, copy milti hai
                    │      ──▶ Queue "analytics"  ──▶ Analytics service  ✅ bound, copy milti hai
                    │
                    ╳  (koi queue / binding nahi)     Loyalty service     ❌ kuch nahi milta
```

Is se ye baatein nikalti hain:

1. **Loyalty service tab tak kuch nahi sunegi** jab tak wo apni queue banakar bind na kare.
2. **Bind karne ke baad bhi purane events nahi milenge.** Exchange ne jo copies pehle bhej di thi, wo sirf tab ki bound queues mein gayi thi. Replay nahi hota. (Isliye quiz ka Q3-c: jawab "nahi".)
3. Agar **koi bhi queue bound nahi** hai, to message discard ho jaata hai. Docs: _"The messages will be lost if no queue is bound to the exchange yet."_

### Do alag layers: bind karna vs consume karna

"Subscribe" shabd do jagah use hota hai, isliye confusion hota hai:

| Layer                          | Kya karta hai                           | Matlab                         |
| ------------------------------ | --------------------------------------- | ------------------------------ |
| **Binding** (queue → exchange) | "Mujhe is exchange ke events chahiye"   | Copy **queue mein pahunchegi** |
| **Consume** (consumer → queue) | "Main queue se messages utha raha hoon" | Copy **process hogi**          |

Dono chahiye. Bound queue hai par koi consume nahi kar raha, to messages queue mein jama hote rehte hain.

### Ulta gotcha: bound queue, par service gayab

Agar kisi service ki queue bound hai par service band ho gayi (ya hamesha ke liye hata di gayi), to broker **messages jama karta rehta hai**, queue badhti jaati hai (memory/disk bharti hai). Service retire karo to uski **queue aur binding bhi delete** karo. (Queue growth aur monitoring: Module 8.)

### Fanout vs selective subscription

Fanout exchange **har bound queue** ko copy deta hai, chahe event kuch bhi ho. Agar Loyalty ko sirf `order.placed` chahiye aur `order.cancelled` nahi, to **direct ya topic exchange** use hota hai, jisme binding mein routing key hoti hai. Detail Module 4 mein.

### Hamare project mein

Aaj repo mein koi exchange, queue ya binding nahi hai. Planned design mein "subscribe" ka matlab hoga: `apps/worker` aur `apps/realtime` startup par apni queue declare karke exchange se bind karenge (Module 9 mein code). Kaunsa service kya sunegi, wo bindings se decide hoga, producer ke code se nahi.

### Q: Ye queue banata kaun hai?

**Application khud banati hai, "declare" karke.** Official docs: _"Before a queue can be used it has to be declared"_, aur declare karne se queue _"created if it does not already exist."_ Matlab ek hi call hai: "ye queue honi chahiye, nahi hai to bana do."

amqplib mein ye `assertQueue` hai (sketch, asli code Module 9 mein):

```ts
const channel = await connection.createChannel();
await channel.assertQueue("image.resize", {
  durable: true,
  arguments: { "x-queue-type": "quorum" }, // official tutorial ka style
});
```

**Declare idempotent hai, par ek shart ke saath:**

```
assertQueue("jobs", { durable: true })
   ├─ queue nahi hai            → ban jaati hai
   ├─ hai, properties same      → kuch nahi hota (no-op)
   └─ hai, properties alag      → ❌ 406 PRECONDITION_FAILED (channel band ho jaata hai)
```

Practical asar: queue ki property (jaise durable ya queue type) badal ke redeploy karoge to error aayega. Queue ko delete karke dobara banana ya migrate karna padta hai. Isliye properties soch-samajh ke chuno.

**Naam ke baare mein (docs se):**

- Naam tum doge, ya empty string do to **broker khud unique naam generate** kar deta hai (tutorial ki temporary queues aise hi banti hain)
- `amq.` se shuru hone wale naam reserved hain, declare karne par `403 ACCESS_REFUSED`
- Naam max 255 bytes

**Kaun declare kare, ye docs ka rule nahi, design convention hai** (queues page isme kuch nahi kehta):

| Option                                                                            | Kab theek                                                                 | Risk                                                                                                            |
| --------------------------------------------------------------------------------- | ------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| **Consumer** apni queue + binding khud declare kare                               | Queue us consumer ka "letterbox" hai, owner wahi. Sabse common.           | Consumer start hone se pehle publish hua to message **discard** (Lesson 4 ka gotcha, jab koi queue bound na ho) |
| **Producer aur consumer dono** declare karein                                     | Idempotent hai, to dono safe, bas properties **bilkul same** honi chahiye | Dono jagah config duplicate, mismatch ho to 406                                                                 |
| **Alag setup step** (startup par ya deploy ke time) saari queues/exchanges banaye | Producer/consumer ke chalne ka order matter nahi karta                    | Ek aur cheez maintain karni padti hai                                                                           |

Dhyan do: **queue message aane se pehle exist karni chahiye**, warna message silently discard ho sakta hai. Isiliye "kaun banaye" sirf style ka sawal nahi, correctness ka sawal bhi hai. (Is par `mandatory` flag aur publisher confirms: Module 4 aur 5.)

**Hamare project mein:** aaj **koi queue, exchange ya channel create nahi karta.** `apps/worker/src/index.ts` sirf `connectWithRetry` se connection banata hai ([index.ts:10](../../../../apps/worker/src/index.ts#L10)), aur pure repo mein `assertQueue`/`assertExchange` nahi mila. Planned docs bhi ye decide nahi karte ki `jobs` aur `events` ki queues kaun declare karega. Ye design faisla hum Module 4, 9 aur 10 mein karenge. Queue ka data broker ke data directory mein rehta hai ([docker-compose.yml:30](../../../../docker-compose.yml#L30)), to durable queue container restart ke baad bhi wahin milti hai.

---

**Same topic ka doosra take (existing notes):** [`../rabbitmq/06-exchanges-routing.md`](../rabbitmq/06-exchanges-routing.md)
