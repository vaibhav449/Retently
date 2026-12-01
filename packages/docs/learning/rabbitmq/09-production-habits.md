# 09: Production ki aadatein

Ab tak ke chapters mein "kya" seekha. Ye chapter "kaise chalate rahein" ke baare mein hai: connection toote, deploy ho, RabbitMQ thak jaaye, tab tumhara code kaise bartaav kare.

---

## 1. Errors ko hamesha suno

amqplib ke connection aur channel dono `error` event dete hain. **Agar koi sunne wala nahi hai to Node process crash ho jaata hai.** Chapter 05 mein `durable: false` wale test mein pehli baar yahi hua tha, poora script gir gaya.

```ts
connection.on("error", (err: Error) => console.error("[rabbitmq] connection error", err));
connection.on("close", () => console.warn("[rabbitmq] connection closed"));
channel.on("error", (err: Error) => console.error("[rabbitmq] channel error", err));
```

### Channel error vs connection error

Kuch galtiyan sirf **channel** band karti hain, kuch poora **connection**. `09-precondition.ts`: ek queue ko alag settings se dobara declare karna.

```ts
import { connect } from "amqplib";

const URL = process.env.RABBITMQ_URL ?? "amqp://app:app@localhost:5672";

const connection = await connect(URL);
const channel = await connection.createChannel();
channel.on("error", (err: Error) => console.log("[channel 'error' event]", err.message));

await channel.assertQueue("hello", { durable: true });
console.log("1st assertQueue (durable: true): theek");

try {
  await channel.assertQueue("hello", { durable: false }); // alag settings!
} catch (err) {
  console.log("2nd assertQueue (durable: false) fail:", (err as Error).message);
}

try {
  channel.sendToQueue("hello", Buffer.from("x"));
} catch (err) {
  console.log("Uske baad us channel pe kuch bhi:", (err as Error).message);
}
await connection.close();
```

Asli output:

```
1st assertQueue (durable: true): theek
[channel 'error' event] Channel closed by server: 406 (PRECONDITION-FAILED) with message "PRECONDITION_FAILED - inequivalent arg 'durable' for queue 'hello' in vhost '/': received 'false' but current is 'true'"
2nd assertQueue (durable: false) fail: Operation failed: QueueDeclare; 406 (PRECONDITION-FAILED) with message "PRECONDITION_FAILED - inequivalent arg 'durable' for queue 'hello' in vhost '/': received 'false' but current is 'true'"
Uske baad us channel pe kuch bhi: Channel closed
```

- `406 PRECONDITION_FAILED`: "is naam ki queue pehle se hai, alag settings ke saath." Ye **bahut common** error hai. Jaise web aur worker ne ek hi queue alag `arguments` se declare kar di.
- Channel band hone ke baad us pe kuch bhi karo, `Channel closed` milega. Connection zinda hai, naya channel bana sakte ho.
- Chapter 05 wala `durable: false` error (541) ne **poora connection** band kiya tha.

Isliye kaam ke hisaab se alag channels rakho: ek channel ki galti doosre kaam ko na roke.

---

## 2. Topology as code: ek jagah, ek sach

**Topology** = exchanges + queues + bindings + unke arguments. Niyam:

1. Saari topology **ek function** mein likho, jaise `assertTopology(channel)`.
2. **Har** app (web, worker, realtime) start hote hi wahi function chalaaye. `assert` idempotent hai, to baar-baar chalana safe hai.
3. Arguments kabhi do jagah alag mat likho, warna upar wala 406.

```ts
// SKETCH: ek shared jagah (chapter 10 mein kahan rakhein, uska sujhaav hai)
export async function assertTopology(ch: Channel) {
  await ch.assertExchange("jobs", "topic", { durable: true });
  await ch.assertExchange("jobs.retry", "topic", { durable: true });
  await ch.assertExchange("events", "topic", { durable: true });

  await ch.assertQueue("jobs.parked", { durable: true, arguments: { "x-queue-type": "quorum" } });

  await ch.assertQueue("grade.short_answer", {
    durable: true,
    arguments: {
      "x-queue-type": "quorum",
      // koi bhi dead-letter seedha parking lot mein (chapter 07 ka "mazboot design")
      "x-dead-letter-exchange": "",
      "x-dead-letter-routing-key": "jobs.parked",
    },
  });
  await ch.bindQueue("grade.short_answer", "jobs", "grade.short_answer");
  // ... baaki queues, aur waiting room
}
```

**Settings badalni hon to?** Queue ke arguments (jaise TTL, type) baad mein `assertQueue` se nahi badalte, 406 aayega. Raaste:

- Nayi queue nayi settings ke saath, naye naam se (`grade.short_answer.v2`), binding shift karo, purani khaali hone do. Ye database migration jaisa hai.
- Kuch settings (dead letter, TTL, length limits) RabbitMQ **policies** se bhi set ho sakti hain. Policies baad mein bina queue dobara banaye badli ja sakti hain. Queue ka **type** policy se nahi badalta.

---

## 3. Connection toota to? Do raaste

RabbitMQ restart hoga (deploy, update), network jhatka dega. Tumhare apps ko wapas judna hai.

### Raasta A: crash-only (humara `apps/worker` abhi yahi karta hai)

```ts
// apps/worker/src/index.ts (asli code)
connection.on("error", (error) => console.error("RabbitMQ connection error", error));
connection.on("close", () => {
  if (shuttingDown) return;
  // Crash on purpose: Docker's restart policy brings the worker back with a fresh connection.
  console.error("RabbitMQ connection closed unexpectedly, exiting");
  process.exit(1);
});
```

Connection gaya to process jaan-boojh ke band. `deploy/compose.prod.yml` ka `restart: unless-stopped` worker ko dobara chalata hai, aur woh shuru se connect (retry ke saath), topology aur consumers banata hai. **Simple, aur galti ki gunjaish kam.** Adhuri jobs ka kya? Ack nahi hue the, to RabbitMQ unhe wapas queue mein daal deta hai (chapter 04).

### Raasta B: amqplib 2 ki built-in recovery

amqplib 2 mein reconnect khud aata hai. Bas `connect` ko `recovery` option do. Sabse zaroori hissa hai `setup`: woh **har (re)connect ke baad** chalta hai, to channels, topology, prefetch aur consumers sab wahin banane hain.

`09-recovery.ts`:

```ts
import { connect } from "amqplib";

const URL = process.env.RABBITMQ_URL ?? "amqp://app:app@localhost:5672";

const connection = await connect(URL, {
  recovery: {
    initialDelay: 500,
    maxDelay: 5000,
    // Har (re)connect ke baad chalta hai: queues, prefetch, consumers yahin banao
    async setup(model) {
      const ch = await model.createChannel();
      await ch.assertQueue("demo.recovery", {
        durable: true,
        arguments: { "x-queue-type": "quorum" },
      });
      await ch.prefetch(1);
      await ch.consume("demo.recovery", (msg) => {
        if (msg === null) return;
        console.log(`[consumer] mila: ${msg.content.toString()}`);
        ch.ack(msg);
      });
      console.log("[setup] channel + consumer taiyaar");
    },
  },
});

connection.on("disconnect", (err: Error) =>
  console.log("[event] disconnect:", err.message.split("\n")[0]),
);
connection.on("reconnect-scheduled", ({ attempt, delay }: { attempt: number; delay: number }) =>
  console.log(`[event] reconnect attempt ${attempt}, ${delay}ms baad`),
);
connection.on("connect", () => console.log("[event] dobara connected"));
```

`09-publish.ts` (test message bhejne ke liye):

```ts
import { connect } from "amqplib";
const connection = await connect(process.env.RABBITMQ_URL ?? "amqp://app:app@localhost:5672");
const ch = await connection.createConfirmChannel();
ch.sendToQueue("demo.recovery", Buffer.from(process.argv[2] ?? "hello"), { persistent: true });
await ch.waitForConfirms();
await connection.close();
```

Experiment: consumer chalate hue RabbitMQ restart:

```bash
pnpm tsx 09-recovery.ts                          # terminal 1: chalta rahega
pnpm tsx 09-publish.ts "restart se PEHLE"         # terminal 2
docker restart study-workspace-dev-rabbitmq-1    # terminal 2
# ~15 second ruko
pnpm tsx 09-publish.ts "restart ke BAAD"          # terminal 2
```

Terminal 1 ka asli output:

```
[setup] channel + consumer taiyaar
[consumer] mila: restart se PEHLE
[event] disconnect: Connection closed: 320 (CONNECTION-FORCED) with message "CONNECTION_FORCED - broker forced connection closure with reason 'shutdown'"
[event] reconnect attempt 1, 563ms baad
[event] reconnect attempt 2, 995ms baad
[event] reconnect attempt 3, 1700ms baad
[event] reconnect attempt 4, 3684ms baad
[event] reconnect attempt 5, 4180ms baad
[setup] channel + consumer taiyaar
[event] dobara connected
[consumer] mila: restart ke BAAD
```

Delays dekho: 0.5s, 1s, 1.7s, 3.7s, 4.2s. Har baar lagbhag dugna (**exponential backoff**), `maxDelay` (5s) pe ruk gaya, aur thoda random (**jitter**, taaki 50 apps ek hi second pe dobara na tootein). Phir `setup` dobara chala aur consumer wapas.

### Kaunsa raasta kab?

|                                                       | Crash-only (A)                              | Recovery (B)                                                                                     |
| ----------------------------------------------------- | ------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| Code                                                  | Sabse simple                                | `setup` mein sab dobara banana padta hai                                                         |
| Process ki baaki cheezein (HTTP server, memory cache) | Restart ho jaati hain                       | Bachi rehti hain                                                                                 |
| Kiske liye sahi                                       | **Worker**: sirf RabbitMQ ka kaam karta hai | **web** aur **realtime**: unka asli kaam (pages, WebSockets) RabbitMQ ke bina bhi chalna chahiye |

Ye baat zaroori hai: revision engine spec kehta hai _"RabbitMQ down → short answers ke liye `503`, baaki sab chalta rahe."_ Agar web crash-only pe chala, to RabbitMQ ke restart pe **poori website** gir jaayegi. Web ke publisher ke liye recovery (B) sahi hai, ya kam se kam "connection nahi hai to `503` do, crash mat karo".

---

## 4. Graceful shutdown: deploy pe job beech mein na toote

Deploy pe Docker purane container ko `SIGTERM` bhejta hai aur **10 second** deta hai. Uske baad zabardasti `SIGKILL`. Sahi band hone ke 4 kadam:

```
SIGTERM
  1. consumer cancel karo   → RabbitMQ naye messages bhejna band kare
  2. haath wale jobs poore karo (aur ack)
  3. channel band
  4. connection band, process exit
```

`09-graceful-shutdown.ts`:

```ts
import { setTimeout as sleep } from "node:timers/promises";
import { connect, type ConsumeMessage } from "amqplib";

const URL = process.env.RABBITMQ_URL ?? "amqp://app:app@localhost:5672";

const connection = await connect(URL);
const ch = await connection.createChannel();
await ch.assertQueue("demo.shutdown", { durable: true, arguments: { "x-queue-type": "quorum" } });
await ch.prefetch(1);

const inFlight = new Set<Promise<void>>();

async function handle(msg: ConsumeMessage) {
  console.log(`[worker] job shuru: ${msg.content.toString()}`);
  await sleep(2000); // lamba kaam, jaise LLM call
  ch.ack(msg);
  console.log(`[worker] job khatam + ack: ${msg.content.toString()}`);
}

const { consumerTag } = await ch.consume("demo.shutdown", (msg) => {
  if (msg === null) return;
  const job = handle(msg).finally(() => inFlight.delete(job));
  inFlight.add(job);
});

let stopping = false;
async function shutdown(signal: string) {
  if (stopping) return;
  stopping = true;
  console.log(`[worker] ${signal} mila: naye jobs lena band`);
  await ch.cancel(consumerTag); // 1. broker: is consumer ko ab kuch mat bhejo
  await Promise.all(inFlight); // 2. jo job haath mein hai, use poora karo
  await ch.close(); // 3. channel band
  await connection.close(); // 4. connection band
  console.log("[worker] saaf-suthra band");
  process.exit(0);
}
process.on("SIGTERM", (s) => void shutdown(s));
process.on("SIGINT", (s) => void shutdown(s));
```

Experiment: queue mein 2 jobs, worker pehli job ke beech `SIGTERM`. Asli output:

```
[worker] job shuru: job-1
[worker] SIGTERM mila: naye jobs lena band
[worker] job khatam + ack: job-1
[worker] saaf-suthra band

$ rmq list_queues name messages messages_unacknowledged
demo.shutdown   1   0          ← job-2 surakshit queue mein, agla worker lega
```

`job-1` adhoora nahi chhoota, `job-2` shuru hi nahi hua aur queue mein bacha. Agar kaam 10 second se lamba ho sakta hai, to compose mein `stop_grace_period: 60s` jaisa time badhao, ya kaam ko chhote jobs mein todo.

> Humare abhi ke `apps/worker` mein step 1 aur 2 nahi hain (abhi koi consumer hi nahi hai). Consumers jodte waqt shutdown ko isi pattern pe badalna.

---

## 5. Jab RabbitMQ "ruko" bole: backpressure

### Publish ka `false`

`channel.publish()` aur `sendToQueue()` ek boolean lautate hain. `false` ka matlab: "mera bhejne ka buffer bhar gaya hai, thoda ruko." Lagaataar bahut saare messages bhejte waqt:

```ts
import { once } from "node:events";

for (const job of jobs) {
  const ok = channel.publish("jobs", "items.generate", Buffer.from(JSON.stringify(job)), {
    persistent: true,
  });
  if (!ok) await once(channel, "drain"); // buffer khaali hone ka intezaar
}
```

### RabbitMQ ki memory/disk bhar gayi

RabbitMQ ki memory ya disk ek had se upar gayi to woh **publishers ko rok deta hai** (consumers chalte rehte hain, taaki queue khaali ho). Connection pe events aate hain:

```ts
connection.on("blocked", (reason: string) =>
  console.warn("RabbitMQ ne publishing rok di:", reason),
);
connection.on("unblocked", () => console.info("RabbitMQ: publishing phir chalu"));
```

Ye dikhe to matlab: consumers peeche reh gaye hain, ya koi queue bina had ke badh rahi hai. Queue ki had `x-max-length` argument se rakh sakte ho.

### Consumer timeout

Koi message **30 minute** (default) tak bina ack ke pada raha, to RabbitMQ us channel ko band kar deta hai. LLM grading ke liye ye door ki baat hai, lekin koi job ghanton chale to use todna padega.

---

## 6. Message design

### Patla message (IDs), mota nahi (data)

```
mota:   { "pdf": "<5 MB base64...>" }                       ← RabbitMQ pe bojh, memory, network
patla:  { "type": "ingest.requested", "sourceId": "src-3" } ← data storage/DB mein, message mein sirf pata
```

Isko **claim check** pattern kehte hain: saamaan locker mein, haath mein sirf token. Build plan bhi PDFs ko object storage mein rakhta hai. Message mein sirf `sourceId` ya storage key jaayegi. Revision engine mein bhi short-answer job mein sirf `reviewId` kaafi hai, worker baaki `review_pending` row se padhega.

### Schema: Zod se validate karo

Message ek **contract** hai producer aur consumer ke beech. Use `packages/contracts` mein Zod se likho, jaise WebSocket ka envelope likha hai:

```ts
import { z } from "zod";

export const gradeShortAnswerJobSchema = z.object({
  type: z.literal("grade.short_answer"),
  v: z.literal(1), // message ka version
  reviewId: z.string().min(1), // idempotency key bhi yahi (chapter 08)
});
export type GradeShortAnswerJob = z.infer<typeof gradeShortAnswerJobSchema>;
```

Bhejna:

```ts
const job: GradeShortAnswerJob = { type: "grade.short_answer", v: 1, reviewId };
channel.publish("jobs", job.type, Buffer.from(JSON.stringify(job)), {
  persistent: true,
  contentType: "application/json",
  messageId: reviewId, // logs aur tracing ke liye
  timestamp: Math.floor(Date.now() / 1000),
});
```

Lena:

```ts
let job: GradeShortAnswerJob;
try {
  job = gradeShortAnswerJobSchema.parse(JSON.parse(msg.content.toString()));
} catch (err) {
  // toota JSON ya galat shape = PERMANENT failure → parking lot (chapter 07), retry bekaar
  return park(msg, err);
}
```

### Versioning ke niyam

Producer aur consumer alag-alag waqt pe deploy hote hain. Kuch der dono versions saath chalenge.

- **Naya field jodna:** optional rakho. Purana consumer use ignore kar dega.
- **Field ka naam badalna ya hatana:** mat karo. Naya `v: 2` banao, consumer kuch time `v: 1` aur `v: 2` dono samjhe, phir `v: 1` hatao.

---

## 7. Monitoring: kya dekhte rehna hai

| Number                          | Kahan                       | Khatre ki ghanti                                             |
| ------------------------------- | --------------------------- | ------------------------------------------------------------ |
| Queue ka **Ready**              | Dashboard → Queues          | Lagaataar badh raha hai: workers peeche hain                 |
| **Unacked**                     | Dashboard → Queues/Channels | Prefetch se zyada, ya kabhi kam nahi hota: ack bhool rahe ho |
| **Consumers** count             | Dashboard → Queues          | **0** = worker mar gaya, koi kaam nahi ho raha               |
| Parking lot / dead letter count | Dashboard → Queues          | **0 se zyada** = kuch fail ho raha hai, dekho                |
| Publish vs deliver rate         | Dashboard → Overview        | Publish zyada, deliver kam: queue bhar rahi hai              |

Revision engine ke spec mein bhi likha hai: _"short-answer queue depth and dead-letter count"_ staging dashboard pe hone chahiye. Shuru mein RabbitMQ ka dashboard kaafi hai. Aage Prometheus/Grafana jod sakte ho.

---

## 8. Security

- **`guest` user mat use karo.** Waise bhi woh sirf localhost se login kar sakta hai. Humare compose files `app` user banati hain, aur production password VM ki `.env` se aata hai.
- **Virtual hosts** se alag duniya bana sakte ho (jaise staging aur production ek hi broker pe). Har user ko sirf apna vhost.
- Internet ke paar connect karna ho to **TLS** (`amqps://`). Humare VM pe RabbitMQ sirf Docker ke andar ke network pe hai, bahar koi port nahi khula.
- Dashboard production mein sirf **SSH tunnel** se (`packages/docs/learning/setup/02-docker/06-vm-setup-aur-pehla-deploy.md`).

---

## Production checklist

- [ ] Connection aur channel pe `error` listeners
- [ ] Ek process = ek connection, kaam ke hisaab se alag channels
- [ ] Topology ek function mein, har app startup pe `assert` kare
- [ ] Job queues: quorum, durable, dead letter exchange set
- [ ] Messages: persistent, patle (IDs), Zod schema + version
- [ ] Publish confirm channel se (zaroori messages)
- [ ] Consumer: `prefetch`, `try/catch`, har raaste pe ack ya reject
- [ ] Retry with delay + parking lot (chapter 07)
- [ ] Handler idempotent (chapter 08)
- [ ] Graceful shutdown: cancel → in-flight poore → close
- [ ] Reconnect: worker crash-only theek, web/realtime recovery
- [ ] Monitoring: queue depth, consumers, parking lot count

Agla chapter: [10: Project blueprint](10-project-blueprint.md), yaani ye sab humare project mein kaise judega.
