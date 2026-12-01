# 07: Jab kaam fail ho: reject, retry, dead letters

Ye tutorial ka sabse zaroori chapter hai. Happy path (sab theek chala) to koi bhi likh leta hai. Production ki asli mehnat ye hai: **jab cheezein fail hon tab kya ho.**

Humare grading worker ke liye ye roz ki baat hogi: LLM timeout karega, rate limit lagega, kabhi koi ajeeb message aayega.

---

## Do tarah ki failures

| Type          | Matlab                            | Example                                                          | Kya karein                                     |
| ------------- | --------------------------------- | ---------------------------------------------------------------- | ---------------------------------------------- |
| **Transient** | Thodi der baad shayad chal jaaye  | LLM timeout, `429` rate limit, DB connection ek pal ke liye gaya | Ruk ke **retry**                               |
| **Permanent** | Kitni bhi baar karo, fail hi hoga | Message ka JSON toota hai, item delete ho chuka, PDF corrupt     | Retry **mat** karo. Alag rakh do, insaan dekhe |

Permanent failure ko retry karna bas time, CPU aur LLM ka bill barbaad karna hai.

---

## Consumer ke paas teen jawab

| Method                           | Matlab                                                        |
| -------------------------------- | ------------------------------------------------------------- |
| `ch.ack(msg)`                    | "Ho gaya." Message delete                                     |
| `ch.reject(msg, requeue)`        | "Process **FAIL** hua"                                        |
| `ch.nack(msg, allUpTo, requeue)` | "Maine process **nahi kiya**" (aur ek saath kai messages bhi) |

`requeue` ka matlab:

- `true`: message **usi queue mein turant wapas**
- `false`: message queue se bahar. Agar queue pe **dead letter exchange** set hai to wahan jaata hai, warna **phenk diya jaata hai**

---

## Khatra #1: turant requeue = infinite loop

Socho LLM 2 minute ke liye down hai, aur worker har fail pe `requeue=true` karta hai. `07-requeue-loop.ts`:

```ts
import { setTimeout as sleep } from "node:timers/promises";
import { connect } from "amqplib";

const URL = process.env.RABBITMQ_URL ?? "amqp://app:app@localhost:5672";
const connection = await connect(URL);
const ch = await connection.createChannel();

await ch.assertQueue("demo.loop", { durable: true }); // classic queue
await ch.purgeQueue("demo.loop");
ch.sendToQueue("demo.loop", Buffer.from("main kabhi process nahi hounga"), { persistent: true });

let deliveries = 0;
await ch.consume("demo.loop", (msg) => {
  if (msg === null) return;
  deliveries++;
  ch.nack(msg, false, true); // fail + turant wapas queue mein
});

await sleep(2000);
console.log(`2 second mein ek hi message ${deliveries} baar deliver hua`);
await connection.close();
```

Asli output:

```
2 second mein ek hi message 3609 baar deliver hua
```

**Ek message, 2 second, 3609 baar.** Asli worker har baar LLM ko call karta, yaani 3609 calls aur unka bill. Logs bhar jaate, CPU 100%. Isko **hot loop** kehte hain. Classic queue mein isko rokne wala koi nahi.

---

## Quorum queues ka bachaav: delivery limit (aur RabbitMQ 4.3 ka twist)

Quorum queues har message ki **failed deliveries** ginti hain. Limit (default **20**, RabbitMQ 4.0 se) paar hui, to message hata diya jaata hai, ya dead-letter kiya jaata hai agar dead letter exchange set hai.

**Lekin RabbitMQ 4.3 mein ek badlaav aaya** ([official docs](https://www.rabbitmq.com/docs/nack)). Ab ginti mein sirf **asli failures** aati hain:

| Kya hua                          | Failure gina gaya? (`x-delivery-count` badha)                 |
| -------------------------------- | ------------------------------------------------------------- |
| `reject(msg, true)`              | **Haan**                                                      |
| `nack(msg, false, true)`         | **Nahi** (4.3 mein "maine process nahi kiya" maana jaata hai) |
| Consumer crash / connection gaya | **Haan**                                                      |

Test karke dekha, `07-nack-vs-reject.ts`:

```ts
import { setTimeout as sleep } from "node:timers/promises";
import { connect } from "amqplib";

const URL = process.env.RABBITMQ_URL ?? "amqp://app:app@localhost:5672";
const connection = await connect(URL);
const admin = await connection.createChannel();

async function loop(queue: string, kind: "nack" | "reject") {
  await admin.deleteQueue(queue);
  await admin.assertQueue(queue, { durable: true, arguments: { "x-queue-type": "quorum" } }); // default limit 20
  admin.sendToQueue(queue, Buffer.from("fail hota rahunga"), { persistent: true });

  const ch = await connection.createChannel();
  let deliveries = 0;
  await ch.consume(queue, (msg) => {
    if (msg === null) return;
    deliveries++;
    if (kind === "nack") ch.nack(msg, false, true);
    else ch.reject(msg, true);
  });
  await sleep(2000);
  await ch.close(); // unacked message (agar ho) queue mein wapas
  await sleep(200);
  const { messageCount } = await admin.checkQueue(queue);
  console.log(
    `${kind.padEnd(6)}: 2s mein ${deliveries} deliveries, message abhi bhi queue mein? ${messageCount === 1 ? "haan" : "nahi (hata diya gaya)"}`,
  );
}

await loop("demo.loop.nack", "nack");
await loop("demo.loop.reject", "reject");
await connection.close();
```

Asli output:

```
nack  : 2s mein 445 deliveries, message abhi bhi queue mein? haan
reject: 2s mein 21 deliveries, message abhi bhi queue mein? nahi (hata diya gaya)
```

- `nack` + requeue: quorum queue pe bhi **infinite loop**.
- `reject` + requeue: 1 delivery + 20 retries = **21**, phir message hata diya gaya.

**Niyam:** processing fail hui to **`reject`** use karo, `nack` nahi. Aur dhyan do: bina dead letter exchange ke message limit ke baad **chupchaap phenk diya gaya**. RabbitMQ ke docs bhi kehte hain: har quorum queue pe dead letter config hona chahiye. Ab wahi seekhte hain.

> Internet ke purane tutorials mein `nack` aur `reject` ek jaise dikhaaye jaate hain. RabbitMQ 4.3 se nahi hain.

---

## Dead letter exchange (DLX): "lost & found" office

Queue pe ek setting: **"jo message yahan se kisi wajah se nikaala jaaye, use is exchange pe bhej do."** Ye 4 wajah hain:

| Reason (`x-death` mein) | Kab                                                        |
| ----------------------- | ---------------------------------------------------------- |
| `rejected`              | Consumer ne `reject`/`nack` kiya, `requeue=false` ke saath |
| `expired`               | Message ka TTL (time limit) khatam                         |
| `maxlen`                | Queue apni max length se bhar gayi                         |
| `delivery_limit`        | Quorum queue mein delivery limit paar                      |

Queue banate waqt set karte hain:

```ts
await ch.assertQueue("demo.poison", {
  durable: true,
  arguments: {
    "x-queue-type": "quorum",
    "x-delivery-limit": 3, // 3 failed deliveries ke baad bas
    "x-dead-letter-exchange": "", // "" = default exchange
    "x-dead-letter-routing-key": "demo.poison.dead",
  },
});
```

### Experiment: zehreela message, `07-quorum-dlx.ts`

```ts
import { setTimeout as sleep } from "node:timers/promises";
import { connect } from "amqplib";

const URL = process.env.RABBITMQ_URL ?? "amqp://app:app@localhost:5672";
const connection = await connect(URL);
const ch = await connection.createChannel();

// Zehreele messages ka thikana
await ch.assertQueue("demo.poison.dead", {
  durable: true,
  arguments: { "x-queue-type": "quorum" },
});
await ch.purgeQueue("demo.poison.dead");

await ch.deleteQueue("demo.poison");
await ch.assertQueue("demo.poison", {
  durable: true,
  arguments: {
    "x-queue-type": "quorum",
    "x-delivery-limit": 3, // 3 failed deliveries ke baad bas
    "x-dead-letter-exchange": "", // "" = default exchange
    "x-dead-letter-routing-key": "demo.poison.dead",
  },
});
ch.sendToQueue("demo.poison", Buffer.from("zehreela message"), { persistent: true });

const consumer = await connection.createChannel();
await consumer.consume("demo.poison", (msg) => {
  if (msg === null) return;
  const h = msg.properties.headers ?? {};
  console.log(
    `delivery: x-delivery-count=${h["x-delivery-count"] ?? 0}, x-acquired-count=${h["x-acquired-count"] ?? 0} -> reject(requeue)`,
  );
  consumer.reject(msg, true); // "process FAIL hua", wapas queue mein
});
await sleep(1500);
await consumer.close();

const dead = await ch.get("demo.poison.dead", { noAck: true });
if (dead) {
  const h = dead.properties.headers ?? {};
  console.log(`\ndemo.poison.dead mein mila: "${dead.content.toString()}"`);
  console.log("  x-first-death-reason:", h["x-first-death-reason"]);
  console.log("  x-first-death-queue :", h["x-first-death-queue"]);
  console.log("  x-death             :", JSON.stringify(h["x-death"], null, 0));
}
await connection.close();
```

Asli output:

```
delivery: x-delivery-count=0, x-acquired-count=0 -> reject(requeue)
delivery: x-delivery-count=1, x-acquired-count=1 -> reject(requeue)
delivery: x-delivery-count=2, x-acquired-count=2 -> reject(requeue)
delivery: x-delivery-count=3, x-acquired-count=3 -> reject(requeue)

demo.poison.dead mein mila: "zehreela message"
  x-first-death-reason: delivery_limit
  x-first-death-queue : demo.poison
  x-death             : [{"count":1,"reason":"delivery_limit","queue":"demo.poison","time":{"!":"timestamp","value":1792331111},"exchange":"","routing-keys":["demo.poison"]}]
```

| Header                 | Matlab                                                                                     |
| ---------------------- | ------------------------------------------------------------------------------------------ |
| `x-delivery-count`     | Ab tak kitni **failed** deliveries (pehli delivery pe header hota hi nahi, isliye 0 dikha) |
| `x-acquired-count`     | Kitni baar kisi consumer ko diya gaya (4.3 mein naya)                                      |
| `x-first-death-reason` | Pehli baar dead-letter kyun hua                                                            |
| `x-death`              | Poori history: kis queue se, kis wajah se, kitni baar (`count`), kab                       |

(`time` ajeeb dikh raha hai: `{"!":"timestamp","value":...}` amqplib ka tareeka hai AMQP timestamp dikhane ka. `value` Unix seconds hai.)

---

## Asli pattern: ruk ke retry, phir parking lot

Delivery limit zehreele messages ko rokta hai, lekin **turant** retry karta hai. LLM 1 minute ke liye down hai to turant 20 retries bekaar hain. Humein chahiye: **fail → kuch second ruko → dobara → 3 baar fail → alag rakh do.**

RabbitMQ mein seedha "2 second baad deliver karna" nahi hota. Isliye ek jugaad use karte hain jo industry mein standard hai: **TTL + DLX se bana waiting room.**

```
                publish("demo.work", "grade")
 web ──────────────────────▶ [ demo.work ] ── "grade" ──▶ ( demo.work.q ) ──▶ worker
                                  ▲                            │
                                  │                            │ reject(requeue=false)
                                  │                            │  (queue ka DLX = demo.work.retry)
                                  │                            ▼
                                  │                   [ demo.work.retry ] ── "grade" ──▶ ( demo.work.retry.q )
                                  │                                                    TTL 2s, koi consumer NAHI
                                  └────────── 2s baad expire → DLX = demo.work ─────────────────┘

 worker: attempt ≥ 3  ──▶ ( demo.work.parked )   ← "parking lot": insaan dekhega
```

Waiting room ek queue hai **jise koi consume nahi karta**. Message wahan TTL (2 second) tak padha rehta hai, expire hota hai, aur expire hone pe us queue ka DLX use **wapas main exchange** pe bhej deta hai. Routing key wahi rehti hai (`grade`), to message wapas `demo.work.q` mein aata hai.

### Code: `07-retry-dlq.ts`

```ts
import { setTimeout as sleep } from "node:timers/promises";
import { connect, type ConsumeMessage } from "amqplib";

const URL = process.env.RABBITMQ_URL ?? "amqp://app:app@localhost:5672";
const MAX_ATTEMPTS = 3;
const RETRY_DELAY_MS = 2000;

const connection = await connect(URL);
const ch = await connection.createChannel();

// ---------- Topology ----------
await ch.assertExchange("demo.work", "direct", { durable: true });
await ch.assertExchange("demo.work.retry", "direct", { durable: true });
for (const q of ["demo.work.q", "demo.work.retry.q", "demo.work.parked"]) await ch.deleteQueue(q);

// Main queue: reject(requeue=false) kiya to message "demo.work.retry" exchange pe jaata hai
await ch.assertQueue("demo.work.q", {
  durable: true,
  arguments: { "x-queue-type": "quorum", "x-dead-letter-exchange": "demo.work.retry" },
});
await ch.bindQueue("demo.work.q", "demo.work", "grade");

// Waiting room: koi consumer nahi. 2s baad message expire hoke wapas "demo.work" pe
await ch.assertQueue("demo.work.retry.q", {
  durable: true,
  arguments: {
    "x-queue-type": "quorum",
    "x-message-ttl": RETRY_DELAY_MS,
    "x-dead-letter-exchange": "demo.work",
  },
});
await ch.bindQueue("demo.work.retry.q", "demo.work.retry", "grade");

// Parking lot: jo 3 baar fail hue, yahan insaan ke dekhne ke liye
await ch.assertQueue("demo.work.parked", {
  durable: true,
  arguments: { "x-queue-type": "quorum" },
});

// ---------- Worker ----------
const t0 = Date.now();
const at = () => `${((Date.now() - t0) / 1000).toFixed(1)}s`;

function attemptNumber(msg: ConsumeMessage): number {
  const deaths = (msg.properties.headers?.["x-death"] ?? []) as Array<{
    queue: string;
    reason: string;
    count: number;
  }>;
  const rejected = deaths.find((d) => d.queue === "demo.work.q" && d.reason === "rejected");
  return (rejected?.count ?? 0) + 1;
}

await ch.consume("demo.work.q", (msg) => {
  if (msg === null) return;
  const attempt = attemptNumber(msg);
  console.log(`[${at()}] attempt ${attempt}: LLM down hai, grading FAIL`);

  if (attempt >= MAX_ATTEMPTS) {
    ch.sendToQueue("demo.work.parked", msg.content, {
      persistent: true,
      headers: { "x-attempts": attempt, "x-last-error": "LLM unavailable" },
    });
    ch.ack(msg);
    console.log(`[${at()}] ${MAX_ATTEMPTS} attempts poore -> demo.work.parked`);
    return;
  }
  ch.reject(msg, false); // requeue=false -> dead-letter -> waiting room
});

ch.publish("demo.work", "grade", Buffer.from(JSON.stringify({ reviewId: "rev-42" })), {
  persistent: true,
});
console.log(`[${at()}] job bheja: rev-42`);

await sleep(6000);
const parked = await ch.get("demo.work.parked", { noAck: true });
console.log(
  `\nparking lot: ${parked?.content.toString()} headers=${JSON.stringify(parked?.properties.headers)}`,
);
await connection.close();
```

Asli output:

```
[0.0s] job bheja: rev-42
[0.0s] attempt 1: LLM down hai, grading FAIL
[2.0s] attempt 2: LLM down hai, grading FAIL
[4.0s] attempt 3: LLM down hai, grading FAIL
[4.0s] 3 attempts poore -> demo.work.parked

parking lot: {"reviewId":"rev-42"} headers={"x-attempts":3,"x-last-error":"LLM unavailable"}
```

Attempts **0s, 2s, 4s** pe hue, bilkul waiting room ke TTL ke hisaab se. Teesre fail ke baad job parking lot mein, error ki details ke saath.

### Attempt kaise gina?

Har baar message `demo.work.q` se reject hoke nikalta hai, RabbitMQ `x-death` mein us `(queue, reason)` jode ka `count` badha deta hai. Humne `queue = "demo.work.q"` aur `reason = "rejected"` wali entry ka count padha, plus 1 = abhi ka attempt. Koi apna counter rakhne ki zaroorat nahi. RabbitMQ khud history rakhta hai.

### Exponential backoff (aage ke liye)

Ek waiting room = ek fixed delay. Badhta delay chahiye (5s, 30s, 2 minute) to:

1. Teen waiting room queues banao, har ek ka apna `x-message-ttl` (5000, 30000, 120000), aur sab pe `x-dead-letter-exchange: "demo.work"` **plus** `x-dead-letter-routing-key: "grade"`. Routing key wapas `grade` set karni padti hai, warna expire hone ke baad message main queue tak nahi pahunchega.
2. Worker fail hone pe `reject` nahi karta. Attempt number dekh ke message ko **khud** sahi waiting room mein publish karta hai, phir original ko `ack` karta hai.
3. Kyunki message ab tum khud publish kar rahe ho, attempt count `x-death` se nahi milega. Use apne header mein rakho (jaise `x-attempt: 2`) aur har publish pe badhao.

Shuruaat ke liye upar wala ek fixed delay kaafi hai. Jab LLM ke outage zyada lambe dikhein, tab backoff jodna.

### Jaal: crash loop + is design = message chupchaap gayab

Upar wala design ek case mein message **kho deta hai**. Ye test karke pakda gaya.

Socho worker ka process kisi message pe **baar-baar crash** hota hai (jaise koi bug us message pe memory phoda deta hai). Crash ko RabbitMQ failure ginta hai, to delivery limit paar hoti hai. Main queue ka DLX `demo.work.retry` hai, to message waiting room mein jaata hai. Wahan se expire hoke wapas main queue ki taraf... aur RabbitMQ use **phenk deta hai**. Asli broker log:

```
[warning] Message dropped because the following list of queues (ordered by death recency) contains
a dead letter cycle without reason 'rejected'. ... [<<"demo.cycle.main">>, <<"demo.cycle.wait">>, <<"demo.cycle.main">>]
```

RabbitMQ ka niyam: agar message dead-letter hote-hote **usi queue mein dobara** pahunchne wala hai, aur us poore chakkar mein kisi consumer ne use `rejected` nahi kiya, to woh infinite cycle maan ke message **drop** kar deta hai. Crash wala chakkar `delivery_limit` → `expired` → wapas hai. Isme `rejected` kahin nahi hai, to message gaya. Na parking lot, na koi error. Bas warning, broker ke log mein.

### Mazboot design (production ke liye yahi)

Do badlaav:

1. **Main queue ka dead letter seedha parking lot pe.** Koi bhi anokhi wajah (crash loop, `delivery_limit`) → message parking lot mein **ruk jaata hai**, kabhi phenka nahi jaata.
2. **Retry worker khud karta hai:** `reject` ki jagah message ki ek **nayi copy** waiting room mein publish karo (attempt apne header `x-attempt` mein), confirm ka intezaar karo, phir original ko `ack` karo. Nayi copy ki `x-death` history saaf hoti hai, to cycle wala niyam kabhi nahi lagta.

```
                                       ┌──── koi bhi dead-letter (crash loop) ────▶ ( demo.safe.parked )
                                       │                                                   ▲
 publish ──▶ [ demo.safe ] ──▶ ( demo.safe.main ) ──▶ worker                               │
                  ▲                                     │  fail, attempt < 3:              │
                  │                                     │  NAYI copy publish (x-attempt+1) │
                  │                                     ▼  + original ack                  │
                  │                         [ demo.safe.retry ] ──▶ ( demo.safe.wait )     │
                  │                                                  TTL 1s                │
                  └──────────────── expire → wapas main ─────────────────┘                 │
                                          worker: attempt ≥ 3 ──────────────────────────────┘
```

`07-safe-retry.ts`:

```ts
import { setTimeout as sleep } from "node:timers/promises";
import { connect, type ConsumeMessage } from "amqplib";

const URL = process.env.RABBITMQ_URL ?? "amqp://app:app@localhost:5672";
const MAX_ATTEMPTS = 3;

const connection = await connect(URL);
const ch = await connection.createConfirmChannel();

// ---------- Topology ----------
await ch.assertExchange("demo.safe", "direct", { durable: true });
await ch.assertExchange("demo.safe.retry", "direct", { durable: true });
for (const q of ["demo.safe.main", "demo.safe.wait", "demo.safe.parked"]) await ch.deleteQueue(q);

// Parking lot: koi DLX nahi, yahan aaya to ruk gaya
await ch.assertQueue("demo.safe.parked", {
  durable: true,
  arguments: { "x-queue-type": "quorum" },
});

// Main queue: koi bhi dead-letter (jaise crash loop -> delivery_limit) SEEDHA parking lot mein
await ch.assertQueue("demo.safe.main", {
  durable: true,
  arguments: {
    "x-queue-type": "quorum",
    "x-delivery-limit": 2,
    "x-dead-letter-exchange": "",
    "x-dead-letter-routing-key": "demo.safe.parked",
  },
});
await ch.bindQueue("demo.safe.main", "demo.safe", "grade");

// Waiting room: worker yahan khud publish karta hai. 1s baad expire -> wapas main
await ch.assertQueue("demo.safe.wait", {
  durable: true,
  arguments: {
    "x-queue-type": "quorum",
    "x-message-ttl": 1000,
    "x-dead-letter-exchange": "demo.safe",
  },
});
await ch.bindQueue("demo.safe.wait", "demo.safe.retry", "grade");

// ---------- Worker ----------
const t0 = Date.now();
const at = () => `${((Date.now() - t0) / 1000).toFixed(1)}s`;

async function retryLater(msg: ConsumeMessage, attempt: number) {
  // Naya message, sirf humara apna header. x-death copy NAHI karte
  ch.publish("demo.safe.retry", "grade", msg.content, {
    persistent: true,
    headers: { "x-attempt": attempt + 1 },
  });
  await ch.waitForConfirms(); // pehle copy pakki ho...
  ch.ack(msg); // ...phir original hatao
}

async function park(msg: ConsumeMessage, reason: string) {
  ch.sendToQueue("demo.safe.parked", msg.content, {
    persistent: true,
    headers: { "x-reason": reason },
  });
  await ch.waitForConfirms();
  ch.ack(msg);
}

await ch.consume("demo.safe.main", (msg) => {
  if (msg === null) return;
  const body = msg.content.toString();
  const attempt = Number(msg.properties.headers?.["x-attempt"] ?? 1);

  if (body === "crash-loop") {
    console.log(`[${at()}] ${body}: worker "crash" (reject requeue=true)`);
    ch.reject(msg, true); // har baar crash jaisa: delivery count badhta hai
    return;
  }

  console.log(`[${at()}] ${body}: attempt ${attempt}, LLM down`);
  if (attempt >= MAX_ATTEMPTS) void park(msg, `${attempt} attempts fail`);
  else void retryLater(msg, attempt);
});

ch.publish("demo.safe", "grade", Buffer.from("rev-1"), { persistent: true });
ch.publish("demo.safe", "grade", Buffer.from("crash-loop"), { persistent: true });

await sleep(4000);
for (
  let m = await ch.get("demo.safe.parked", { noAck: true });
  m;
  m = await ch.get("demo.safe.parked", { noAck: true })
) {
  const h = m.properties.headers ?? {};
  console.log(
    `parked: ${m.content.toString()}  reason=${String(h["x-reason"] ?? h["x-first-death-reason"])}`,
  );
}
await connection.close();
```

Asli output:

```
[0.0s] rev-1: attempt 1, LLM down
[0.1s] crash-loop: worker "crash" (reject requeue=true)
[0.1s] crash-loop: worker "crash" (reject requeue=true)
[0.1s] crash-loop: worker "crash" (reject requeue=true)
[1.1s] rev-1: attempt 2, LLM down
[2.2s] rev-1: attempt 3, LLM down
parked: crash-loop  reason=delivery_limit
parked: rev-1  reason=3 attempts fail
```

Dono raaste parking lot tak pahunche: `rev-1` 3 retries ke baad (worker ne park kiya), aur `crash-loop` delivery limit se (RabbitMQ ne khud park kiya). **Kuch nahi khoya.**

Do baatein:

- `retryLater` mein **pehle publish + confirm, phir ack**. Ulta kiya aur beech mein crash hua, to job kho jaata. Is order mein crash hua to bas ek extra copy banegi, jise idempotency sambhaal legi (chapter 08).
- Ye wahi "khud publish karo" wala tareeka hai jo neeche exponential backoff ke liye bhi chahiye. Ek hi design dono kaam karta hai.

### Parking lot ka kya karein?

- Dashboard → queue → **Get messages** se dekho ki kya fail hua aur kyun (`x-last-error` header isi liye daala).
- Bug theek karo, phir message ko wapas main exchange pe publish karo (dashboard ke **Publish message** se, ya chhoti script se).
- Parking lot mein message aana = **alert**. Iska count monitor karo ([chapter 09](09-production-habits.md)).

---

## Poora faisla ek flowchart mein

Har job handler yahi sochta hai:

```
message aaya
  │
  ├─ parse/validate fail? ─────────────────────────▶ PERMANENT → parking lot + ack
  │
  ├─ pehle hi ho chuka? (idempotency, chapter 08) ──▶ ack (duplicate tha, kuch mat karo)
  │
  ├─ kaam karo
  │     ├─ success ─────────────────────────────────▶ ack
  │     └─ error
  │          ├─ permanent ───────────────────────────▶ parking lot + "failed" mark + ack
  │          └─ transient
  │                ├─ attempt < MAX ─────────────────▶ waiting room mein nayi copy (x-attempt+1), confirm, ack
  │                └─ attempt ≥ MAX ─────────────────▶ parking lot + "failed" mark + ack
  │
  └─ (worker baar-baar crash) ── RabbitMQ: delivery_limit ──▶ queue ka DLX → seedha parking lot
```

Revision engine ka spec bilkul yahi kehta hai (`02-architecture.md`, failure table): _"LLM provider down → worker retries with backoff, then dead-letters; `review_pending.status = 'failed'`; UI offers retry; nothing recorded."_ Upar ka flowchart wahi hai, RabbitMQ ki bhasha mein.

---

## Khud karke dekho

1. `07-retry-dlq.ts` mein `RETRY_DELAY_MS` 5000 karo. Attempts ke beech ka gap dekho.
2. Worker ko aisa banao ki attempt 2 pe **success** ho (`if (attempt === 2) { ch.ack(msg); return; }`). Message parking lot tak nahi pahunchna chahiye.
3. Script chalte waqt dashboard pe `demo.work.retry.q` dekho. Message 2 second ke liye wahan dikhega, phir gayab.
4. `07-quorum-dlx.ts` mein `reject` ko `nack` karo. Kya ab bhi dead letter queue mein kuch aata hai? Kyun nahi?
5. `07-safe-retry.ts` chalate waqt doosre terminal mein `docker logs -f study-workspace-dev-rabbitmq-1` kholo. "dead letter cycle" wali warning **nahi** aani chahiye. Phir `07-retry-dlq.ts` ke main queue pe `"x-delivery-limit": 1` jodo, worker ko `ch.reject(msg, true)` karwao, aur log mein warning dekho.

Agla chapter: [08: Idempotency aur ordering](08-idempotency-ordering.md)
