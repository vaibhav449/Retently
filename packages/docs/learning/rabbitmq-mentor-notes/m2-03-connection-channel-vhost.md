# Module 2, Lesson 3: Connection, Channel aur Virtual Host

> **Status:** 🟡 Taught. Quiz ke answers pending.
> **Pichla lesson:** [m2-02-binding-and-routing-key.md](m2-02-binding-and-routing-key.md)

Ab tak humne dekha ki broker ke **andar** kya hota hai (exchange, binding, queue). Is lesson mein dekhte hain ki tumhara **app broker se kaise judta hai**, aur broker ke andar **alag-alag duniya** kaise banti hain.

---

## A. Problem Statement

Teen sawaal:

1. App broker se **kaise baat** karta hai? Har message ke liye naya connection kholte hain?
2. Ek app mein kai kaam hain (publish karna, consume karna, queue declare karna). Sabke liye **alag TCP connection** kholna padega?
3. Agar ek hi broker par **dev, staging aur tests** chalane hon, to unki queues aapas mein **mix** na hon, ye kaise?

Jawab: **connection** (app aur broker ke beech ki line), **channel** (us line ke andar halki lanes), aur **virtual host** (broker ke andar alag duniya).

## B. Intuition: Courier Office ka Gate, Counters aur Floors

| Courier office                                                               | RabbitMQ                                         |
| ---------------------------------------------------------------------------- | ------------------------------------------------ |
| Main gate: ID check, entry, **mehnga** (security, registration)              | **Connection**: TCP + authentication             |
| Gate ke andar alag counters, jahan **ek saath kai kaam** ho sakte hain       | **Channels**: ek connection ke andar halki lanes |
| Building ke alag floors: har floor ke apne letterboxes, apne rules, apne log | **Virtual hosts**                                |
| Gate par batana padta hai "mujhe 3rd floor jaana hai"                        | Connect karte waqt **vhost choose** karna        |

Do baatein yaad rakhne ki:

- Gate se roz ghusna-nikalna mehnga hai. Ek baar andar aao, **din bhar andar raho**, aur alag-alag counters se kaam karo.
- 3rd floor ka aadmi 5th floor ke letterbox mein haath nahi daal sakta.

## C. Technical Explanation

### 1. Connection

Official docs: connection ek **long-lived TCP link** hai. Client open karta hai, server authenticate karta hai, aur client use tab tak rakhta hai jab tak RabbitMQ chahiye. Ek client library connection = ek TCP connection.

Sabse zaroori rule (docs se):

> RabbitMQ protocols _"assume long-lived connections (a new connection is not opened per protocol operation) for efficiency."_

Aur jo app unneeded connections close nahi karte, wo node ke resources khatam kar sakte hain.

**Publisher aur consumer ke liye alag connections** (docs: _"when possible, publishers and consumers use separate connections"_). Wajah: jab publishers broker ko queues ke jhele se zyada tez bhejte hain, to RabbitMQ publishing connections par **flow control** lagata hai. Alag connection ho to consumers us rok se bache rehte hain.

### 2. Channel

Docs: channel ek _"lightweight connection that shares a single TCP connection."_ Wajah: bahut saari TCP connections kholna resources kharch karta hai aur firewall configuration mushkil karta hai.

| Baat                | Docs ka kehna                                                                          |
| ------------------- | -------------------------------------------------------------------------------------- |
| Kab kholte hain     | Connection kholne ke turant baad                                                       |
| Kitni der           | Long-lived honi chahiye                                                                |
| Connection band to? | Uske saare channels band                                                               |
| Threading           | Aam taur par har thread/process ke liye alag channel, **share nahi karte**             |
| Kitne               | Zyada tar apps ke liye **single-digit** channels per connection                        |
| Leak                | Channel baar-baar khol ke band na karna node ke resources khatam karta hai             |
| Limit               | `channel_max`, connection time par negotiate hota hai. Cross karne par connection band |

**Soft errors sirf channel band karte hain, connection nahi.** Docs: `406 PRECONDITION_FAILED`, `403 ACCESS_REFUSED`, `404 NOT_FOUND`, `405 RESOURCE_LOCKED` jaisi galtiyon par sirf wo channel band hota hai. Application naya channel khol ke retry kar sakta hai.

Yaad hai Module 1 ka queue declare? Alag properties ke saath re-declare karne par **406 PRECONDITION_FAILED** aata tha. Ab pata chala ki wo **channel** ko maarta hai, poori connection ko nahi.

Ek aur docs ki baat jo aage kaam aayegi (Module 5): agar channel ack ke turant baad band ho jaaye, to wo acks queue tak pahunch bhi sakte hain aur nahi bhi. Unacked messages requeue hote hain aur redelivered mark hote hain.

### 3. Virtual host (vhost)

Docs: _"Virtual hosts provide logical grouping and separation of resources."_ Har vhost ke apne **exchanges, queues, bindings, permissions aur policies** hote hain.

- Default vhost ka naam **`/`** hai
- Client connect karte waqt batata hai ki kaunse vhost se judna hai
- Docs: _"Connections to a vhost can only operate on exchanges, queues, bindings, and so on in that vhost."_ Doosre vhost ki cheezein dikhti hi nahi
- Permissions **per vhost** hoti hain: _"A user doesn't have global permissions, only permissions in one or more virtual hosts."_
- RabbitMQ ko docs _"a multi-tenant system"_ kehte hain. Misaal: alag QA environments

**Dhyan se:** docs saaf kehte hain ki _"Separation of physical resources is not a goal of virtual hosts."_ Yaani vhost naam-space aur permissions ka alag-alag set hai, **CPU, memory ya disk ka alag-alag hissa nahi**. Haan, per-vhost limits (jaise max connections, max queues) lagayi ja sakti hain.

### 4. URL mein ye sab kahan dikhta hai

Format (AMQP URI spec):

```
amqp://[user[:password]@]host[:port][/vhost]
```

- Default port **5672** (agar port na likho)
- `amqps://` = TLS, default port 5671
- vhost `/` ko URI mein **`%2f`** likhte hain (`amqp://host/%2f`), kyunki `/` URI mein separator hai
- Agar vhost likha hi nahi (`amqp://host`), to spec **default nahi batata**, implementation par chhodta hai. Tumhare project ka URL aisa hi hai (neeche dekho)

## D. Visual Explanation

### 1. Teeno ek tasveer mein

```
 apps/worker (ek process)
 ┌──────────────────────────────┐
 │  channel 1  (jobs consume)   │──┐
 │  channel 2  (events publish) │──┤   ek TCP connection (long-lived, authenticated)
 └──────────────────────────────┘  │
                                    ▼
 ┌───────────────────────── RabbitMQ broker ─────────────────────────┐
 │                                                                    │
 │  vhost "/"                          vhost "staging" (example)      │
 │  ┌──────────────────────────┐       ┌──────────────────────────┐  │
 │  │ exchange: jobs           │       │ exchange: jobs           │  │
 │  │ queue: items, grading    │       │ queue: items, grading    │  │
 │  │ permissions: user "app"  │       │ permissions: user "ci"   │  │
 │  └──────────────────────────┘       └──────────────────────────┘  │
 │      ↑ ye dono ek-dusre ko dikhte nahi: naam same ho sakta hai     │
 └────────────────────────────────────────────────────────────────────┘
```

### 2. Soft error ka asar: sirf channel marta hai

```mermaid
sequenceDiagram
    participant A as App
    participant B as Broker

    A->>B: TCP connect + auth + vhost "/"
    A->>B: channel 1 khola
    A->>B: assertQueue("jobs", durable: true)
    A->>B: channel 2 khola
    A->>B: assertQueue("jobs", durable: false)
    B-->>A: 406 PRECONDITION_FAILED
    Note over A,B: channel 2 band.<br/>Connection aur channel 1 zinda.
    A->>B: naya channel 3 khola, kaam jaari
    A->>B: connection.close
    Note over A,B: connection ke saath saare channels band
```

### 3. Publisher aur consumer alag connection par

```
Ek hi connection par:                      Alag connections par (docs ka recommendation):

  publish + consume ─── conn A              publish  ─── conn A  ← flow control yahan lagega
                                            consume  ─── conn B  ← consumers bache rehte hain
  publish pe flow control laga to
  consume bhi prabhavit ho sakta hai
```

## E. Practical Example

Worker jo jobs lekar results publish karta hai (sketch, asli code Module 9 mein):

```ts
// Process start par: connection EK baar, long-lived
const consumeConn = await connect(url); // jobs sunne ke liye
const publishConn = await connect(url); // events bhejne ke liye (docs: alag connection when possible)

// Har connection par chhote kaam ke liye channel
const consumeCh = await consumeConn.createChannel();
const publishCh = await publishConn.createChannel();

// Channel par soft error aaya to channel hi marta hai: use alag handle karo
consumeCh.on("error", (err) => {
  /* 406, 404 jaise errors: naya channel kholo */
});

// Process band hone par saaf-safai
await consumeCh.close();
await consumeConn.close();
```

Teen galtiyan jo log karte hain:

| Galti                                              | Natija                                                               |
| -------------------------------------------------- | -------------------------------------------------------------------- |
| Har HTTP request par `connect()`                   | Handshake baar-baar, node ke resources par bojh, docs ka seedha ulta |
| Channel kholna par band na karna                   | Channel leak, ek din broker par resource khatam                      |
| Ek hi channel par kai async tasks ka kaam ek saath | Docs ka rule: channel share nahi karte (threads/processes ke beech)  |

## F. Connection to Your Project

### Worker: ek connection, koi channel nahi

[`apps/worker/src/index.ts`](../../../../apps/worker/src/index.ts#L10) mein `connectWithRetry(env.RABBITMQ_URL)` se **ek connection** banta hai. Uske baad:

- `connection.on("error", ...)` sirf log karta hai ([L13](../../../../apps/worker/src/index.ts#L13))
- `connection.on("close", ...)` unexpected close par `process.exit(1)` karta hai ([L14-19](../../../../apps/worker/src/index.ts#L14-L19))
- `createChannel()` **kahin nahi hai**, yaani koi channel nahi

Ye connection-level handling hai. Jab channels aayenge, tab **channel-level errors** (jaise queue declare mein 406) ko alag se handle karna padega, warna ek soft error poori connection ko restart karwane tak pahunch sakta hai ya chupchap kaam rok sakta hai.

### Worker publisher bhi hai aur consumer bhi

Lesson 3 (Module 1) mein dekha tha ki worker `jobs` consume karega aur `events` publish karega ([build-plan.md:96-97](../../build-plan.md#L96-L97)). Docs ke recommendation ke hisaab se isme **do connections** sahi lagti hain (ek consume, ek publish), taaki publish ka flow control consuming ko na rokay. Abhi code mein ek hi connection hai, kyunki abhi kuch consume ya publish hota hi nahi. Ye design faisla Module 9 mein.

### `apps/web`: Next.js mein connection ka khatra

[`apps/web/lib/db.ts`](../../../../apps/web/lib/db.ts#L4-L10) ka comment dekho:

> One client per process. In development, hot reload re-runs this module, so the client is kept on `globalThis` to avoid opening a new pool each time.

Yahi problem RabbitMQ publisher connection ke saath aayegi. Agar `apps/web` mein publish karne ke liye module-level `connect()` karoge, to dev mein **har hot reload par nayi connection** khulegi aur purani band nahi hogi. Docs ke hisaab se ye connection leak hai. Isliye wahan bhi `getDb()` jaisa pattern chahiye: **ek process, ek connection**, `globalThis` par cache. Aur har route handler ke andar `connect()` karna to bilkul galat hoga.

### Vhost: aaj kaam ka nahi, par idea

[`RABBITMQ_URL`](../../../../.env.example) hai `amqp://app:app@localhost:5672`, yaani **vhost likha hi nahi**. URI spec bina vhost ke default nahi batata, to ye `amqplib` par depend karta hai. Practically wo `/` use karta hai, par ye maine **amqplib ke docs se is session mein verify nahi kiya**. Module 3 mein Management UI ke "Virtual host" column mein dekh kar confirm karenge.

Aaj dev aur prod ka **alag broker container** hai ([docker-compose.yml:21](../../../../docker-compose.yml#L21) aur [compose.prod.yml:88](../../../../deploy/compose.prod.yml#L88)), to vhost isolation ki zaroorat nahi. Ek idea (mera, docs mein nahi): README ke hisaab se integration tests har run mein apna DB banate aur drop karte hain ([README.md:23](../../../../README.md#L23)). RabbitMQ ke tests ke liye bhi har run mein ek alag vhost wahi kaam kar sakta hai, taaki test ki queues aapas mein na ulajhein.

Aur `env.ts` mein URL ka scheme `amqp` ya `amqps` dono allowed hai ([env.ts:4](../../../../apps/worker/src/env.ts#L4)). `amqps` TLS ke liye hai, uski baat Module 8 mein.

## G. Common Mistakes

1. **Har request ya message par nayi connection.** Docs ka seedha ulta. Connection long-lived, per process.
2. **Connection ya channel leak.** Kholna par band na karna, ya dev hot reload mein connection duplicate hona.
3. **Ek channel ko kai concurrent kaamon mein share karna.** Docs ka rule: har thread/process ka apna channel.
4. **Publisher aur consumer ek hi connection par.** Docs: separate when possible, flow control ki wajah se.
5. **Channel error ko connection error samajhna.** 406/404/403/405 sirf channel band karte hain. Connection zinda hai, naya channel kholo.
6. **Vhost ko resource wall samajhna.** Docs: physical resources ka alag hona vhost ka goal nahi.
7. **Vhost mismatch.** Ek app `/` mein queue banata hai, doosra `staging` se connect karke wahi queue dhundhta hai. Dikhegi hi nahi, aur ye confusing "queue gayab" bug hota hai.

## H. Knowledge Check

1. Connection aur channel mein kya fark hai? Kaun kitna mehnga hai, aur ek app ko kitne chahiye? Har HTTP request par nayi connection kyun galat hai?
2. **Scenario:** worker ne queue `jobs` `durable: true` se declare ki thi. Naye deploy ka code usse `durable: false` ke saath declare karta hai. Kya girega: channel ya connection? Baaki channels ka kya hoga?
3. Vhost mein kaun si do cheezein alag hoti hain? App vhost kaise choose karta hai? Agar staging aur prod ek hi broker par chalane ho, to kya karoge, aur vhost kaunsi cheez **nahi** deta?
4. **Project:** Next.js dev mein hot reload har baar module dobara chalata hai. `apps/web` mein RabbitMQ publisher connection ke liye `getDb()` jaisi kaunsi cheez chahiye aur kyun? Aur worker ke publisher aur consumer ek hi connection par kyun nahi hone chahiye (docs ka reason)?

---

**Same topic ka doosra take (existing notes):** [`../rabbitmq/02-mental-model.md`](../rabbitmq/02-mental-model.md)
