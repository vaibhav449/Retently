# 06: Exchanges aur routing

Ab tak hum default exchange se seedha ek queue mein bhej rahe the. Asli project mein kai tarah ke messages hain (ingestion, grading, notifications) aur har ek alag jagah jaana chahiye. Ye kaam **exchange** ka hai.

**Daak-ghar ka chhantai kamra socho:** chitthiyan aati hain, har lifafe pe pin code (routing key) likha hai. Chhantai karne wala niyamon (bindings) ke hisaab se har chitthi sahi box (queue) mein daalta hai. Kabhi ek chitthi ki photocopy kai box mein jaati hai, kabhi kisi box mein nahi.

Exchange ke 4 type hain. Har type alag niyam se chhaantta hai.

---

## 1. Direct: routing key bilkul match

```
                       binding "pdf"
 publish(key="pdf") ──▶ [ direct ] ──────────────▶ ( pdf-queue )
                            │      binding "email"
                            └────────────────────▶ ( email-queue )
```

Message ki routing key **bilkul wahi** honi chahiye jo binding mein likhi hai. `"pdf"` sirf `pdf-queue` mein jaayega.

Default exchange bhi ek direct exchange hi hai, jisme har queue apne naam se bound hai.

## 2. Fanout: sabko copy

```
                       ┌──▶ ( instance-1 queue )
 publish(key=kuch bhi) ┼──▶ ( instance-2 queue )     ← routing key ignore
     [ fanout ]        └──▶ ( instance-3 queue )
```

Har bound queue ko **ek copy**. Routing key dekhi hi nahi jaati. Kaam aata hai broadcast ke liye, jaise "sab servers apna cache saaf karo".

## 3. Topic: pattern se match (sabse kaam ka)

Routing key mein shabd **dots** se alag hote hain: `grade.short_answer`, `ingest.requested`, `user.42`. Binding mein do wildcards chalte hain:

| Wildcard | Matlab                  | Example binding | Match karta hai                   | Match nahi karta     |
| -------- | ----------------------- | --------------- | --------------------------------- | -------------------- |
| `*`      | **Exactly ek** shabd    | `grade.*`       | `grade.short_answer`, `grade.mcq` | `grade`, `grade.a.b` |
| `#`      | **Zero ya zyada** shabd | `grade.#`       | `grade`, `grade.x`, `grade.x.y`   | `ingest.x`           |
| `#`      | akela                   | `#`             | **sab kuch**                      |                      |

## 4. Headers: rarely

Routing key ki jagah message headers se match. Bahut kam use hota hai. Abhi chhod do.

---

## Experiment: topic routing, `06-topic-routing.ts`

Ek topic exchange `demo.jobs`, teen queues:

```
                          "ingest.*"
                       ┌──────────────▶ ( demo.ingest )
                       │  "grade.*"
 publish ──▶ [demo.jobs]┼──────────────▶ ( demo.grading )
   (topic)             │  "#"
                       └──────────────▶ ( demo.audit )     ← har cheez ki copy
```

```ts
import { connect } from "amqplib";

const URL = process.env.RABBITMQ_URL ?? "amqp://app:app@localhost:5672";

const connection = await connect(URL);
const ch = await connection.createChannel();

await ch.assertExchange("demo.jobs", "topic", { durable: true });

const bindings = {
  "demo.ingest": "ingest.*", // ingest.<kuch bhi ek shabd>
  "demo.grading": "grade.*", // grade.<kuch bhi ek shabd>
  "demo.audit": "#", // sab kuch
};
for (const [queue, pattern] of Object.entries(bindings)) {
  await ch.assertQueue(queue, { durable: true });
  await ch.purgeQueue(queue);
  await ch.bindQueue(queue, "demo.jobs", pattern);
}

for (const key of [
  "ingest.requested",
  "grade.short_answer",
  "items.generate",
  "grade.short_answer.retry",
]) {
  ch.publish("demo.jobs", key, Buffer.from(key));
}
await new Promise((r) => setTimeout(r, 300)); // broker ko routing ka time do

for (const queue of Object.keys(bindings)) {
  const got: string[] = [];
  for (let m = await ch.get(queue, { noAck: true }); m; m = await ch.get(queue, { noAck: true })) {
    got.push(m.content.toString());
  }
  console.log(`${queue.padEnd(13)} <- ${got.join(", ") || "(kuch nahi)"}`);
}
await connection.close();
```

Asli output:

```
demo.ingest   <- ingest.requested
demo.grading  <- grade.short_answer
demo.audit    <- ingest.requested, grade.short_answer, items.generate, grade.short_answer.retry
```

Har line samjho:

| Routing key                | Kahan gaya      | Kyun                                                                                                                                    |
| -------------------------- | --------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| `ingest.requested`         | ingest + audit  | `ingest.*` match (2 shabd), aur `#` sab match karta hai                                                                                 |
| `grade.short_answer`       | grading + audit | `grade.*` match                                                                                                                         |
| `items.generate`           | **sirf audit**  | Kisi specific queue ki binding nahi. `audit` na hoti to message **chupchaap gayab** ([chapter 05](05-durability-confirms.md) wala jaal) |
| `grade.short_answer.retry` | **sirf audit**  | 3 shabd hain, `grade.*` sirf 2 shabd maangta hai. `grade.#` hota to match karta                                                         |

Ek message ki **kai copies** ban sakti hain (ek har matching queue mein), aur ek queue ki **kai bindings** ho sakti hain. Rishta many-to-many hai.

---

## Command vs event: naam rakhne ka tareeka

Messages do tarah ke hote hain, aur naam se pata chalna chahiye:

|                 | Command (job)                            | Event (khabar)                     |
| --------------- | ---------------------------------------- | ---------------------------------- |
| Matlab          | "Ye **karo**"                            | "Ye **ho gaya**"                   |
| Example         | `grade.short_answer`, `ingest.requested` | `grade.completed`, `ingest.failed` |
| Kitne consumers | **Ek** (koi ek worker kaam kare)         | **Koi bhi**, jise interest ho      |
| Kaun bhejta hai | Jo kaam karwana chahta hai               | Jisne kaam kiya                    |

Humare build plan mein yahi do exchanges hain: `jobs` (commands) aur `events` (khabrein).

---

## Humare project ki routing

```
                     ┌─── "ingest.requested" ───▶ ( ingest )            ──▶ worker
 web / realtime ──▶ [ jobs ] ── "items.generate" ──▶ ( items.generate )  ──▶ worker
   (topic)           └─── "grade.short_answer" ─▶ ( grade.short_answer ) ──▶ worker

 worker ──▶ [ events ] ── "user.*" ──▶ ( amq.gen-... exclusive )  ──▶ realtime ──▶ browser socket
             (topic)      routing key: user.<id>
```

### Realtime ko notification kaise milta hai: `06-events-listener.ts`

Har realtime server start hote hi apni ek **exclusive** queue banata hai (chapter 05) aur use `user.*` se bind karta hai. Worker event bhejta hai `user.42` key ke saath, realtime us user ke socket pe forward karta hai.

```ts
import { setTimeout as sleep } from "node:timers/promises";
import { connect } from "amqplib";

const URL = process.env.RABBITMQ_URL ?? "amqp://app:app@localhost:5672";
const connection = await connect(URL);
const ch = await connection.createChannel();

await ch.assertExchange("demo.events", "topic", { durable: true });

// Har realtime server ki apni temporary queue: naam broker dega, connection band -> queue khatam
const { queue } = await ch.assertQueue("", { exclusive: true });
await ch.bindQueue(queue, "demo.events", "user.*");
console.log(`[realtime] meri queue: ${queue}, binding: user.*`);

await ch.consume(
  queue,
  (msg) => {
    if (msg === null) return;
    const userId = msg.fields.routingKey.split(".")[1];
    console.log(`[realtime] user ${userId} ke socket pe bhejo: ${msg.content.toString()}`);
  },
  { noAck: true },
); // notification chhoot bhi jaaye to UI polling se sambhal leta hai

// Worker ki taraf se teen events
for (const [key, body] of [
  ["user.42", '{"type":"grade.completed","reviewId":"rev-9"}'],
  ["user.7", '{"type":"ingest.completed","sourceId":"src-3"}'],
  ["system.health", '{"ok":true}'],
] as const) {
  ch.publish("demo.events", key, Buffer.from(body));
}

await sleep(500);
await connection.close();
```

Asli output:

```
[realtime] meri queue: amq.gen-fRg6ghLHhr5wg83FVVUoyA, binding: user.*
[realtime] user 42 ke socket pe bhejo: {"type":"grade.completed","reviewId":"rev-9"}
[realtime] user 7 ke socket pe bhejo: {"type":"ingest.completed","sourceId":"src-3"}
```

`system.health` nahi aaya, kyunki woh `user.*` se match nahi karta.

**Yahan `noAck: true` kyun theek hai,** jabki jobs ke liye mana kiya tha? Notification sirf "ek khabar" hai. Realtime crash hua to uski exclusive queue waise bhi khatam ho jaati hai. Aur revision engine ka spec pehle se kehta hai ki WebSocket notification chhoot jaaye to UI `GET /api/review/result/:id` se poll kar leta hai. Asli **kaam** (grading ka result) database mein pakka hai. Ye message sirf khabar hai.

> Abhi humare paas ek hi realtime server hai. Kal do hue, to dono ko har event milega (dono ki binding `user.*`), aur jiske paas woh user connected hai wahi forward karega. Doosra chhod dega. Simple aur sahi.

---

## Khud karke dekho

1. `06-topic-routing.ts` mein ek aur queue jodo, binding `*.short_answer` ke saath. Kya `grade.short_answer` ab teen queues mein jaayega?
2. `grade.*` ko `grade.#` karo. Ab `grade.short_answer.retry` kahan jaata hai?
3. `demo.audit` wali binding hatao aur dobara chalao. `items.generate` ka kya hua? (Jawab: gayab. Isi liye chapter 05 ka `mandatory` aur startup pe topology banana zaroori hai.)
4. Dashboard → **Exchanges** → `demo.jobs` pe click karo. Neeche **Bindings** mein teeno queues aur unke patterns dikhenge. Wahin se **Publish message** karke routing khud test karo.

Agla chapter: [07: Failures, retry, dead letters](07-failures-retry-dlq.md)
