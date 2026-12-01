# Module 1, Lesson 3: Producers, Consumers aur Point-to-Point

> **Status:** ✅ Aage badh gaye (quiz ke answers nahi diye; Module 1 revision sheet mein poochenge)
> **Pichla lesson:** [m1-02-message-queue-broker.md](m1-02-message-queue-broker.md) · **Agla:** [m1-04-pub-sub-and-event-driven.md](m1-04-pub-sub-and-event-driven.md)

Lesson 2 mein humne cheezein dekhi (message, queue, broker). Ab **kirdaar (roles)** dekhte hain: kaun bhejta hai, kaun leta hai, aur ek message kitne logon tak jaata hai.

---

## A. Problem Statement

Ab hamare paas ek broker hai jisme queue hai. Teen sawaal bache hain:

1. Queue mein message **daalne** wala kaun, aur **uthane** wala kaun? Un dono ki zimmedari kya hai?
2. Kya ek app dono ho sakta hai?
3. Agar queue par **kai workers** baithe hain, to ek message **kise** milega? Sabko? Kisi ek ko?

Pehle do sawaal ka jawab hai **producer** aur **consumer**. Teesre ka jawab hai **point-to-point** pattern.

## B. Intuition: Restaurant, phir se

| Restaurant                             | Messaging             | Role                                          |
| -------------------------------------- | --------------------- | --------------------------------------------- |
| Waiter jo parchi rail par lagata hai   | **Producer**          | Kaam _maangta_ hai, wait nahi karta           |
| Chef jo parchi uthakar dish banata hai | **Consumer**          | Kaam _karta_ hai, khatam hone par bataata hai |
| Kitchen mein 3 chef, ek hi ticket rail | **Competing workers** | Har parchi **kisi ek** chef ko jaati hai      |

Do baatein dhyan se:

- Waiter ko **pata nahi** ki aaj kaunsa chef hai, kitne chef hain, ya woh kis language mein sochta hai. Use bas parchi ka format pata hai.
- Ek parchi par **ek hi chef** dish banata hai. Do chef ek hi dish banayein to customer ko do dish aur bill double. Yehi hai **point-to-point**.

## C. Technical Explanation

### 1. Producer

Producer = **koi bhi application jo message bana kar broker ko bhejta hai.**

| Producer ko pata hai                      | Producer ko pata nahi         |
| ----------------------------------------- | ----------------------------- |
| Broker ka address aur credentials         | Kaun sa consumer message lega |
| Message ka format (contract)              | Kitne consumers hain          |
| Kisko bhejna hai (exchange/queue ka naam) | Kaam kab aur kaise hoga       |

Producer ki zimmedari:

1. Valid message banana (schema ke hisaab se)
2. Broker ko bhejna
3. **Publish fail ho sakta hai** (broker down, network issue), is case ko handle karna. (Isme "publisher confirms" aate hain, Module 5.)

Producer message bhej kar **aage badh jaata hai**. Result ka intezaar nahi karta (jaise Lesson 1 ka `202 Accepted`).

### 2. Consumer

Official docs ke words: _"a consumer is an application (or application instance) that consumes and acknowledges messages."_

Consumer kaise kaam karta hai:

1. Broker ke saath ek **subscription (consumer registration)** banata hai ek queue par
2. Broker message **push** karta hai, consumer baar-baar poochta nahi. (Polling wala `basic.get` hai, par docs use _"strongly recommended against"_ kehte hain, sirf integration tests ke liye theek hai.)
3. Consumer kaam karta hai
4. Kaam hone par broker ko **ack** bhejta hai (Module 5)

Producer aur consumer mein ek bada practical fark hai: **consumer ek long-running process hota hai.** HTTP handler ki tarah "request aayi to chalo" nahi, woh hamesha zinda rehkar messages ka intezaar karta hai. Isliye uska startup, crash, aur shutdown behaviour bhi sochna padta hai.

### 3. Ek app dono ho sakta hai

Producer/consumer **kirdaar hain, app ki type nahi.** Docs bhi kehte hain ki consumer app _"can also publish messages and thus be a publisher at the same time."_ Ek hi worker jobs consume karke results publish kar sakta hai. Aage dekhenge, tumhare project ka worker bilkul yehi karega.

### 4. Point-to-point

**Point-to-point** = ek message **ek hi consumer** tak jaata hai.

Chahe queue par 1 consumer ho ya 10, har message sirf **kisi ek** ko milta hai. Consumers aapas mein kaam **baant lete hain**. Isse "work queue" ya "task queue" kehte hain (general messaging mein "competing consumers" naam bhi chalta hai).

Default behaviour (official docs): _"By default, RabbitMQ will send each message to the next consumer, in sequence."_ Yaani **round-robin**: m1 → consumer 1, m2 → consumer 2, m3 → consumer 1...

Isse do fayde milte hain:

- **Horizontal scaling:** kaam zyada hai? Bas ek aur worker chalu karo, code nahi badalna.
- **Failure tolerance:** ek worker mar jaaye to baaki chalte rehte hain.

Do honest caveats:

- Round-robin **busy-ness nahi dekhta.** Docs: broker _"doesn't look at the number of unacknowledged messages for a consumer."_ Slow worker ke saath dikkat aati hai (`prefetch`, Module 5 aur 7).
- **"Ek consumer" ka matlab "ek hi baar" nahi hai.** Agar worker ack bhejne se pehle mar jaaye, to broker message _re-queue_ karta hai aur doosra consumer use dobara process kar sakta hai. Isse "at-least-once delivery" kehte hain, aur isiliye **idempotency** zaroori hai (Module 5 aur 8).

## D. Visual Explanation

### 1. Kai producers, ek queue, kai consumers

```mermaid
flowchart LR
    P1["Producer A"] --> Q
    P2["Producer B"] --> Q
    subgraph BR["Broker (RabbitMQ)"]
        Q[("work queue")]
    end
    Q -->|"m1, m3, m5<br/>(round-robin)"| C1["Consumer 1"]
    Q -->|"m2, m4, m6"| C2["Consumer 2"]
```

Dhyan do: **koi bhi message dono consumers ko nahi gaya.** Har ek message sirf ek ko mila.

### 2. Message ek-ek karke baantna

```mermaid
sequenceDiagram
    participant P as Producer
    participant Q as Queue
    participant C1 as Consumer 1
    participant C2 as Consumer 2

    P->>Q: m1
    P->>Q: m2
    P->>Q: m3
    Note over P: producer free, wait nahi kar raha
    Q->>C1: m1
    Q->>C2: m2
    Q->>C1: m3
    C1->>Q: ack m1
    C2->>Q: ack m2
    C1->>Q: ack m3
```

### 3. Scaling: consumers badhao, wait ghatao

```
1 worker :  [m1][m2][m3][m4][m5][m6]  ──▶  W1 karta hai saare 6   =  6 units time
3 workers:  W1: [m1][m4]
            W2: [m2][m5]               ──▶  har worker 2 karta hai =  2 units time
            W3: [m3][m6]
```

## E. Practical Example

**Image resize service.** User photo upload karta hai, aur hume thumbnails banane hain (slow kaam).

```ts
// Producer side (web API). Sketch, asli code Module 9 mein.
channel.sendToQueue("image.resize", Buffer.from(JSON.stringify({ image_id: "img_42" })), {
  persistent: true,
});
// Bas itna. Result ka intezaar NAHI. API turant user ko 202 de deti hai.

// Consumer side (worker process). Sketch.
channel.consume(
  "image.resize",
  async (msg) => {
    if (!msg) return; // consumer cancel hua
    const job = JSON.parse(msg.content.toString());
    await resizeImage(job.image_id); // asli kaam
    channel.ack(msg); // "ho gaya, hata do"
  },
  { noAck: false }, // manual ack
);
```

(Ye shape official Work Queues tutorial ke JS example se liya hai: `sendToQueue`, `consume`, `ack`.)

**Numbers:** maan lo ek upload par 90 images aati hain, har resize 10 sec leta hai.

| Workers | Total time       |
| ------- | ---------------- |
| 1       | 900 sec (15 min) |
| 3       | ~300 sec (5 min) |
| 9       | ~100 sec         |

Code same raha, sirf workers badhaye. (Real life mein limit bhi aati hai: CPU, DB connections, ya external API rate limit.)

## F. Connection to Your Project

### Aaj kaun kya hai

**Aaj repo mein koi producer ya consumer nahi hai.** [`apps/worker/src/index.ts`](../../../../apps/worker/src/index.ts#L10) sirf connection banata hai (`connectWithRetry`). Na channel banta hai, na queue declare hoti hai, na consume hota hai, na publish. Is lesson ke hisaab se worker abhi **na producer hai na consumer**, bas broker se judaa hua hai.

### Planned roles (docs mein, code mein nahi)

```mermaid
flowchart LR
    W["apps/web<br/>PRODUCER"] -->|"ingest.requested"| J[("RabbitMQ<br/>jobs")]
    J --> K["apps/worker<br/>CONSUMER of jobs<br/>+ PRODUCER of events"]
    K -->|"ingest.completed / failed"| E[("RabbitMQ<br/>events")]
    E --> R["apps/realtime<br/>CONSUMER of events"]
```

| App             | Role                                                                                           | Source                                                                                                   |
| --------------- | ---------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| `apps/web`      | **Producer.** Upload route aur har `document.changed` par `ingest.requested` publish karta hai | [task-distribution.md:220](../../task-distribution.md#L220), [build-plan.md:96](../../build-plan.md#L96) |
| `apps/worker`   | **Consumer** of `jobs` (`ingestSource()`, `generateItems()` call karta hai, success par ack)   | [task-distribution.md:219](../../task-distribution.md#L219)                                              |
| `apps/worker`   | **Producer** of `events` (`ingest.completed`, `ingest.failed`, `grade.completed`)              | [build-plan.md:97](../../build-plan.md#L97)                                                              |
| `apps/realtime` | **Consumer** of `events`, user ke socket tak forward karta hai                                 | [build-plan.md:98](../../build-plan.md#L98)                                                              |

Yaani **worker dono kirdaar nibhayega.** Yehi wo "ek app dono" wali baat hai.

### Point-to-point kahan fit hota hai

- `ingest.requested`: ek source ko **ek hi worker** ingest kare, do nahi. Point-to-point.
- `items.generate`: ek PDF ke 90 chunks = 90 messages. Kai workers unhe baant sakte hain, to ingestion tezi se khatam hoga. Lekin LLM ke rate limit aur cost budget ki wajah se workers ki limit hogi ([`LlmUsage`](../../../db/prisma/schema.prisma#L344) daily budget check ke liye hai).
- `grade.short_answer`: ek answer ek hi baar grade ho.

(`ingest.completed` ka user ke socket tak pahunchna alag sawal hai. "Ek message, kai listeners" wala pattern Lesson 4 mein.)

### Existing code ke baare mein teen observations

1. **Graceful shutdown abhi simple hai.** `shutdown()` seedha `await connection.close()` karta hai ([index.ts:52](../../../../apps/worker/src/index.ts#L52)). Abhi koi message in-flight nahi hota, to theek hai. Jab consumers aayenge, tab ye sochna padega ki bacha hua message poora ho aur ack ho, uske baad exit. (Module 8.)
2. **Crash-on-close ek jaan-boojh kar liya gaya faisla hai** ([index.ts:14-19](../../../../apps/worker/src/index.ts#L14-L19)). Docker restart policy worker ko wapas laati hai. Official tutorial ke hisaab se, jo message ack hone se pehle worker mar gaya, broker use _re-queue_ kar deta hai, to message khoyega nahi.
3. **Phase 2 ka exit criterion isi lesson se judta hai:** _"Killing the worker mid-job and restarting it produces no duplicate items"_ ([task-distribution.md:233](../../task-distribution.md#L233)). Yaani message dobara aayega (at-least-once), aur consumer ko duplicate se bachna hoga. Iska poora matlab Module 5 aur 8 mein khulega.

### Ek jaal jo abhi dikh jaana chahiye (dual write)

`apps/web` ka upload route pehle DB mein `Source` row likhega, phir `ingest.requested` publish karega. Agar **DB commit ho gaya par publish fail** (broker 10 sec ke liye down), to Source row hai par ingestion kabhi shuru nahi hoga. Ye "dual write problem" hai, jiske solutions (publisher confirms, retry, outbox) hum Module 5 aur 8 mein dekhenge. Abhi bas yaad rakho: **producer ka publish fail ho sakta hai.**

## G. Common Mistakes

1. **Producer se result ki ummeed.** Message bhejna function call nahi hai. Result ke liye alag raasta chahiye: DB status, ya ek "completed" event (jaise `ingest.completed`).
2. **Point-to-point ko "exactly once" samajhna.** Nahi. Ek consumer ko milta hai, par worker mar jaaye to doosre ko dobara mil sakta hai. Duplicates ke liye idempotent consumer banao.
3. **"Kai consumers = sabko har message milega."** Ek hi queue par kai consumers hon to kaam _baantta_ hai. Sabko copy chahiye to alag pattern hai (pub-sub, Lesson 4).
4. **Order ki guarantee maan lena.** Kai consumers ke saath messages alag-alag speed se complete hote hain, to "m1 pehle khatam hoga" ki ummeed mat rakho (Module 7).
5. **Producer ke publish failure ko ignore karna.** Khaaskar jab DB write ke saath publish karna ho (dual write).
6. **Role ko app ka type samajhna.** "Worker sirf consumer hota hai" galat hai. Worker publish bhi kar sakta hai.

## H. Knowledge Check

1. Producer aur consumer ke baare mein 2-2 baatein likho. Kya ek hi app dono ho sakta hai? Apne project se example do.
2. Ek queue par 3 consumers hain aur 6 messages aaye. Default behaviour mein kaunsa consumer kitne messages lega? Kya har consumer ko saare 6 milenge? Aur "ek message = ek consumer" ka matlab "ek hi baar process hoga" kyun nahi hai?
3. **Scenario:** `apps/web` ka upload route pehle DB mein `Source` row likhta hai, phir `ingest.requested` publish karta hai. DB commit ho gaya, par us waqt broker 10 sec ke liye down tha aur publish fail ho gaya. System ki kya state hogi, aur user ko kya dikhega? Do possible fixes ka andaza lagao (sahi na bhi ho to chalega, hum aage seekhenge).
4. **Lesson 2 se carry-over** (wahan quiz skip hua): teammate `ingest.requested` mein poori 30 MB ki PDF base64 mein daal raha hai. Kam se kam 2 problems batao, aur ek behtar message ka JSON (4-5 fields) likho.

---

**Same topic ka doosra take (existing notes):** [`../rabbitmq/04-work-queues-ack-prefetch.md`](../rabbitmq/04-work-queues-ack-prefetch.md)
