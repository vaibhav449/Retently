# Module 1, Lesson 2: Message, Queue aur Broker

> **Status:** ✅ Aage badh gaye (quiz ke answers nahi diye; Q3 ka carry-over Lesson 3 ke quiz mein hai)
> **Pichla lesson:** [m1-01-why-message-queues.md](m1-01-why-message-queues.md) · **Agla:** [m1-03-producers-consumers-point-to-point.md](m1-03-producers-consumers-point-to-point.md)

Is lesson mein teen shabd hain, par teeno ek hi kahani ke hisse hain, isliye saath mein seekhte hain: **Message** (kya bheja jaata hai), **Queue** (kahan rukta hai), **Broker** (kaun sambhalta hai).

---

## A. Problem Statement

Lesson 1 mein humne bola: "parchi likho, ticket rail par laga do, chef utha lega." Par yeh teen sawaal khade karta hai:

1. **Parchi mein kya likha ho?** Poora order ya sirf order number? Kis format mein?
2. **Rail kahan lagi ho?** Agar rail waiter ki jeb mein hai (yaani tumhare API process ki memory mein), to waiter ke jaate hi parchiyan gayab.
3. **Rail ka dhyan kaun rakhe?** Kaun parchiyan ginega, chef ko dega, aur chef ke gir jaane par parchi wapas rakhega?

Jawab: **Message**, **Queue**, **Broker**.

## B. Intuition: Daak-ghar (Post Office)

RabbitMQ ka official tutorial khud yahi analogy deta hai: RabbitMQ ek **message broker** hai, _"it accepts and forwards messages"_, post office ki tarah.

| Daak-ghar                    | Messaging   | Matlab                                                    |
| ---------------------------- | ----------- | --------------------------------------------------------- |
| Chitthi + lifafa             | **Message** | Data (andar ki chitthi) + uske details (lifafe par likha) |
| Letter box                   | **Queue**   | Chitthiyan jahan intezaar karti hain                      |
| Post office (poori building) | **Broker**  | Wo jagah aur system jo sab sambhalta hai                  |

Restaurant wali analogy se bhi mila lo: parchi = message, ticket rail = queue, aur _restaurant manager jo rail ka record rakhta hai_ = broker.

## C. Technical Explanation

### 1. Message

Message ke **do hisse** hote hain:

| Hissa                       | Kya hai                                                 | Example                                                                                                   |
| --------------------------- | ------------------------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| **Payload** (body)          | Asli data. Broker ke liye yeh **opaque byte array** hai | `{"type":"ingest.requested","source_id":"..."}`                                                           |
| **Attributes** (properties) | Payload ke baare mein metadata                          | content type, routing key, delivery mode (persistent ya nahi), priority, expiration (TTL), custom headers |

Do baatein jo yaad rakhni hain (official docs se verify ki hain):

- Broker payload ko _"will not inspect or modify"_ karta. Andar JSON hai ya image, usse farak nahi padta. Isliye payload ka format (aur uska schema) **tumhari zimmedari** hai, broker ki nahi.
- Attributes mein se kuch (jaise routing key, delivery mode) broker **khud use karta hai**. Baaki (jaise custom headers) tumhare apne liye hain.

Practically, hum aksar JSON ko string banate hain aur bytes mein badalte hain.

**Message design ka golden rule:** message mein **kaam ki description** daalo, poora data nahi. "Source #42 ko ingest karo" bhejo, PDF ke 30 MB bytes nahi. Worker ID se DB ya storage se data khud utha lega.

Aur ek aur cheez: naam se hi message ka matlab pata chalna chahiye. `ingest.requested` = "kaam maanga gaya" (command). `ingest.completed` = "kaam ho gaya" (event). Is farak par Lesson 4 mein detail se baat karenge.

### 2. Queue

Queue ek **buffer** hai jo messages ko tab tak rakhta hai jab tak koi consumer unhe le na le. Official docs ke words: queues _"store messages that are consumed by applications"_, aur tutorial ke hisaab se yeh _essentially a large message buffer_ hai, jiski limit host ki memory aur disk hai.

Queue ki khaas baatein:

- **Broker ke andar rehti hai**, tumhare app process ke andar nahi. Isliye tumhara API crash ho to bhi messages bache rehte hain. (Broker restart par bachna alag cheez hai: _durability_, Module 5.)
- **Generally FIFO**: pehle aaya, pehle gaya. Par multiple consumers aur retries ke saath yeh guarantee kamzor ho jaati hai (Module 7).
- Queue ke kuch **properties** hote hain: name, durability, exclusivity, auto-delete, optional arguments. Aur use istemaal karne se pehle **declare** karna padta hai.
- **Kai producers ek hi queue mein bhej sakte hain, aur kai consumers ek hi queue se utha sakte hain.**
- Queue **database nahi hai.** Yeh kaam _pass karne_ ki jagah hai, history rakhne ya "queue mein dhundhne" ki nahi. Message process ho gaya (ack hua) to queue se hat jaata hai.

### 3. Broker

Broker ek **alag server program** hai jo producer aur consumer ke beech baitha hai. Docs ke hisaab se publishers aur consumers aur broker _alag machines par_ reh sakte hain.

Broker ke kaam:

- Producers ke connections accept karna aur authenticate karna
- Messages receive karna aur sahi queue tak pahunchana (routing, Module 2)
- Messages store karna
- Consumers ko deliver karna, aur yeh track karna ki kaunsa message process hua
- Consumer gir jaaye to message dobara dena

**Alag broker hi kyun, array kyun nahi?** Teen wajah:

1. App restart ya crash par kaam nahi marta
2. Kai services (aur kai languages) ek hi jagah se baat kar sakti hain
3. Acks, persistence, redelivery jaise mushkil hisse tumhe khud nahi likhne padte

**Broker ki price (honest):** ek aur server jise chalana, monitor karna, secure karna aur backup/HA sochna padta hai. Agar broker hi gir gaya, to sab ruk jaata hai (Module 8 mein clustering).

**Broker tumhara business logic nahi chalata.** Woh sirf messages move karta hai. Kaam consumer karta hai.

## D. Visual Explanation

### 1. Teeno ek saath

```mermaid
flowchart LR
    P["Producer<br/>(kaam maangne wala)"]
    subgraph BR["Broker (RabbitMQ server)"]
        Q[("Queue<br/>messages ki line")]
    end
    C["Consumer<br/>(kaam karne wala)"]

    P -->|"1. message bhejta hai"| Q
    Q -->|"2. message deliver hota hai"| C
```

(Asal mein producer aur queue ke beech ek **exchange** hota hai. Woh Module 2 mein. Abhi simple rakh rahe hain.)

### 2. Message ki anatomy

```
┌───────────────────────── Message ─────────────────────────┐
│  ATTRIBUTES (properties)            ← broker inko padhta   │
│    content_type : application/json                         │
│    delivery_mode: persistent                               │
│    expiration   : (optional TTL)                           │
│    headers      : { ... }                                  │
│  ───────────────────────────────────────────────────────── │
│  PAYLOAD (bytes)                    ← broker nahi padhta   │
│    {"type":"ingest.requested","source_id":"<uuid>"}        │
└────────────────────────────────────────────────────────────┘
```

### 3. Message ka safar

```mermaid
sequenceDiagram
    participant P as Producer
    participant B as Broker
    participant Q as Queue
    participant C as Consumer

    C->>B: consume (queue se subscribe)
    P->>B: publish (payload + attributes)
    B->>Q: message queue mein rakha
    P-->>P: turant aage badh gaya
    Q->>C: broker message push karta hai
    C->>C: kaam karta hai
    C->>B: ack ("ho gaya, hata do")
    B->>Q: message remove
```

Consumer pehle broker se _subscribe_ karta hai. Phir broker message **push** karta hai, consumer poll nahi karta. `ack` ka poora matlab Module 5 mein.

### 4. Queue broker mein kyun, app mein kyun nahi

```
❌ Queue app ke andar (in-memory array):
   API process:  jobs = [job1, job2, job3]
   💥 crash / redeploy  →  jobs = []   →  3 kaam hamesha ke liye gaye

✅ Queue broker mein:
   API process ──▶ [ RabbitMQ: job1, job2, job3 ]
   💥 API crash     →  jobs abhi bhi broker mein hain,
                       naya process aakar utha leta hai
   (broker khud restart ho to bachna = durability, Module 5)
```

## E. Practical Example

Backend mein "welcome email" job ka message:

```ts
// Message = bytes. Aksar JSON string ko Buffer banate hain.
const payload = {
  type: "email.welcome",
  user_id: "usr_123",
  requested_at: "2026-10-31T10:00:00Z",
};
const body = Buffer.from(JSON.stringify(payload)); // ← yeh hai PAYLOAD

// Attributes alag se jaate hain (sketch; asli API Module 9 mein):
const attributes = { contentType: "application/json", persistent: true };
```

**Achha vs. bura message:**

| ❌ Bura                                 | ✅ Achha                                                |
| --------------------------------------- | ------------------------------------------------------- |
| `{ "pdf_base64": "<30 MB string>" }`    | `{ "type": "ingest.requested", "source_id": "<uuid>" }` |
| Poora user object (email, DOB, sab)     | `{ "user_id": "usr_123" }`                              |
| Koi `type` nahi, sirf `{ "data": ... }` | `type` se pata chale ye kya hai                         |

Kyun: bade messages broker ki memory/disk khate hain, sensitive data Management UI aur logs mein dikh sakta hai, aur ID bhejne se worker hamesha **latest data** padhta hai.

## F. Connection to Your Project

| Concept                  | Aaj repo mein (existing)                                                                                                                                                  | Planned (docs mein, code mein nahi)                                                                                                                                                       |
| ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Message**              | Koi RabbitMQ message nahi. Par WebSocket par ek message-jaisa shape hai: [`wsEnvelopeSchema`](../../../contracts/src/ws.ts#L4) = `{ type, payload, request_id }`          | `ingest.requested`, `items.generate`, `grade.short_answer` (jobs) aur `ingest.completed`, `ingest.failed`, `grade.completed` (events). [build-plan.md:96-97](../../build-plan.md#L96-L97) |
| **Queue**                | Koi nahi                                                                                                                                                                  | Docs sirf exchanges aur routing keys likhte hain. **Queue ke naam abhi decide nahi hue** (hum Module 4 aur 10 mein design karenge)                                                        |
| **Broker**               | RabbitMQ container: [docker-compose.yml:21-36](../../../../docker-compose.yml#L21-L36), prod mein [compose.prod.yml:88-105](../../../../deploy/compose.prod.yml#L88-L105) | Wahi                                                                                                                                                                                      |
| **Broker se connection** | Worker: [`connectWithRetry(env.RABBITMQ_URL)`](../../../../apps/worker/src/index.ts#L10), URL `amqp://app:app@localhost:5672` ([.env.example](../../../../.env.example))  | Isi connection par consumers lagenge                                                                                                                                                      |

Teen concrete observations:

1. **Queue broker ke data directory mein rehti hai.** Dev compose mein volume `rabbitmq:/var/lib/rabbitmq` hai ([L30](../../../../docker-compose.yml#L30)). Prod compose ka comment ([L91](../../../../deploy/compose.prod.yml#L91)) kehta hai: _"RabbitMQ keys its data directory on the hostname. A fixed one keeps queues across container recreation."_ Yeh "queue broker mein rehti hai" ka real-life saboot hai.

2. **Message mein ID bhejo, data nahi.** Repo ka design pehle se isi taraf ishara karta hai. PDFs object storage mein jaate hain, Postgres mein nahi ([build-plan.md:67](../../build-plan.md#L67)), aur `Source` par `fileKey` hai ([schema.prisma:136](../../../db/prisma/schema.prisma#L136)). To `ingest.requested` mein `source_id` kaafi hoga, PDF bytes nahi. Isi tarah `grade.short_answer` mein sirf `review_id` aa sakta hai, aur worker `ReviewPending` row ([schema.prisma:304](../../../db/prisma/schema.prisma#L304)) se baaki padh lega. _(Yeh ek possible design hai, abhi decide nahi hua.)_

3. **Message ek contract hai.** Broker payload nahi dekhta, to galat shape ka message sirf **consumer** pakdega. Isliye repo ka rule ([build-plan.md:61](../../build-plan.md#L61)) ki "one schema per contract shape, shared by web, realtime and worker" (Zod, `packages/contracts`) yahan seedha kaam aayega.

**Yaad rakhna:** is repo mein "queue" ka matlab do cheezein hai. **Review queue ranker** (aaj kaun se questions revise karne hain) aur **RabbitMQ queue**. Dono bilkul alag hain.

## G. Common Mistakes

1. **Message mein poora data bhar dena.** Bade payloads broker ko slow karte hain. Reference (ID) bhejo.
2. **Queue ko database samajhna.** Woh "dhundhne" ya "history" ke liye nahi hai. Processed message queue se hat jaata hai.
3. **"Broker mera kaam kar dega."** Broker sirf messages move karta hai. Kaam consumer ka hai.
4. **"Broker payload validate karega."** Nahi. Broker bytes ko dekhta bhi nahi. Validation consumer (aur producer) ki zimmedari hai.
5. **Sensitive data message mein daalna.** Messages Management UI aur logs mein dikh sakte hain. Password, token, personal data mat bhejo.
6. **Message ko edit ya cancel kar sakte ho sochna.** Publish hone ke baad message badla nahi ja sakta. Badlav ke liye naya message bhejna padta hai (aur consumer ko usse sambhalna aana chahiye; "idempotency", Module 8).

## H. Knowledge Check

1. Message ke do hisse kaun se hain, aur broker payload ke saath kya karta hai aur kya nahi?
2. Queue broker ke andar kyun rehti hai, tumhare app ke array mein kyun nahi? Agar API process crash ho jaaye to dono design mein kya hoga?
3. **Scenario:** tumhara teammate `ingest.requested` message mein poori 30 MB ki PDF base64 mein daal raha hai. Kam se kam 2 problems batao, aur ek behtar message ka JSON likho (4-5 fields).
4. **Lesson 1 se carry-over** (kyunki wahan quiz skip hua): `POST /api/review/answer` ko queue mein daalna galat kyun hoga? Ek-do line mein.

---

**Same topic ka doosra take (existing notes):** [`../rabbitmq/02-mental-model.md`](../rabbitmq/02-mental-model.md)
