# 05: Kuch kho na jaaye: durability aur publisher confirms

Message teen jagah kho sakta hai:

```
 Producer ──────(1)──────▶ RabbitMQ ──────(3)──────▶ Consumer
             network toota,     │                worker crash
             RabbitMQ ne liya   │(2)             (chapter 04: ack ne solve kiya)
             ya nahi?           ▼
                        RabbitMQ restart hua,
                        memory wale messages gaye?
```

| Khatra                                           | Ilaaj                              | Kahan                |
| ------------------------------------------------ | ---------------------------------- | -------------------- |
| (3) Worker kaam ke beech mara                    | Manual ack                         | Chapter 04 (ho gaya) |
| (2) RabbitMQ restart                             | Durable queue + persistent message | Is chapter mein      |
| (1) Producer ko pata hi nahi ki message pahuncha | Publisher confirms                 | Is chapter mein      |

---

## Part 1: durability

Do alag cheezein hain, aur **dono** chahiye:

| Setting                         | Kya bachata hai                                  | Bina iske                 |
| ------------------------------- | ------------------------------------------------ | ------------------------- |
| `durable: true` (queue pe)      | Queue ki **definition** restart ke baad bhi rahe | Restart pe queue hi gayab |
| `persistent: true` (message pe) | Message **disk pe** likha jaaye                  | Restart pe message gayab  |

Durable queue mein non-persistent message daala? Restart ke baad queue rahegi, message nahi.

### Experiment: RabbitMQ ko restart karke dekho

`05-durability.ts`: ek durable queue mein 3 persistent aur 3 transient messages.

```ts
import { connect } from "amqplib";

const URL = process.env.RABBITMQ_URL ?? "amqp://app:app@localhost:5672";

const connection = await connect(URL);
const channel = await connection.createChannel();
await channel.assertQueue("durability-test", { durable: true });
await channel.purgeQueue("durability-test");

for (let i = 1; i <= 3; i++) {
  channel.sendToQueue("durability-test", Buffer.from(`persistent ${i}`), { persistent: true });
  channel.sendToQueue("durability-test", Buffer.from(`transient ${i}`), { persistent: false });
}
console.log("6 messages bheje: 3 persistent, 3 transient");
await channel.close();
await connection.close();
```

`05-read-back.ts`: queue mein jo bacha hai, padh ke dikhao.

```ts
import { connect } from "amqplib";

const URL = process.env.RABBITMQ_URL ?? "amqp://app:app@localhost:5672";
const connection = await connect(URL);
const ch = await connection.createChannel();

for (;;) {
  const msg = await ch.get("durability-test", { noAck: true }); // ek message "kheencho"
  if (!msg) break;
  console.log("  bacha:", msg.content.toString());
}
await connection.close();
```

Chalao (asli output):

```
$ pnpm tsx 05-durability.ts
6 messages bheje: 3 persistent, 3 transient

$ rmq list_queues name messages
durability-test   6

$ docker restart study-workspace-dev-rabbitmq-1      # RabbitMQ band, phir chalu
# ~15 second ruko (docker ps mein "healthy" aane do)

$ pnpm tsx 05-read-back.ts
  bacha: persistent 1
  bacha: persistent 2
  bacha: persistent 3
```

Transient wale teeno restart mein **gayab**. Jobs ke liye niyam: **queue `durable: true`, message `persistent: true`, hamesha.**

> `ch.get()` naya tareeka hai: consumer ki tarah RabbitMQ ke push ka intezaar nahi karta, ek message khud **kheench** leta hai. Debugging aur scripts ke liye achha hai. Asli workers mein `consume` use karo, woh zyada efficient hai.

### RabbitMQ 4 ka badlaav: `durable: false` queue mana hai

Bahut purane tutorials (RabbitMQ ke official hello world ke purane versions bhi) `assertQueue("hello", { durable: false })` likhte the. RabbitMQ 4.3 pe ye karke dekho, `05-transient-queue.ts`:

```ts
import { connect } from "amqplib";

const URL = process.env.RABBITMQ_URL ?? "amqp://app:app@localhost:5672";

// 1) durable: false + non-exclusive (purane tutorials yahi likhte hain)
const first = await connect(URL);
first.on("error", (err: Error) => console.log("[connection error]", err.message.split("\n")[0]));
const ch = await first.createChannel();
try {
  await ch.assertQueue("demo.transient", { durable: false });
  console.log("queue ban gayi");
} catch (err) {
  console.log("assertQueue fail:", (err as Error).message.split("\n")[0]);
}

// 2) exclusive: sirf is connection ki temporary queue, naam broker dega
const second = await connect(URL);
const ch2 = await second.createChannel();
const { queue } = await ch2.assertQueue("", { exclusive: true });
console.log("exclusive queue bani:", queue);
await second.close(); // connection band -> queue apne aap delete
```

Asli output:

```
[connection error] Connection closed: 541 (INTERNAL-ERROR) with message "INTERNAL_ERROR - Feature `transient_nonexcl_queues` is deprecated.
assertQueue fail: Channel ended, no reply will be forthcoming
exclusive queue bani: amq.gen-r2lh6xPSRmxElcg5td42sA
```

Do baatein:

1. RabbitMQ ne sirf channel nahi, **poora connection** band kar diya. Usi connection ke saare channels gaye.
2. Agar `first.on("error", ...)` na hota to Node process **crash** ho jaata. Pehli baar test karte waqt yahi hua. Connection pe error listener hamesha lagao ([chapter 09](09-production-habits.md)).

**To temporary queue chahiye to kya karein?** `exclusive: true` use karo (upar part 2). Aisi queue sirf usi connection ki hoti hai aur connection band hote hi apne aap delete ho jaati hai. Naam `""` diya to broker khud ek naam deta hai (`amq.gen-...`). Realtime server ko notifications ke liye aisi hi queue chahiye hogi ([chapter 06](06-exchanges-routing.md)).

### Queue ke do type: classic aur quorum

|                   | **Classic** (default)                      | **Quorum**                                                                    |
| ----------------- | ------------------------------------------ | ----------------------------------------------------------------------------- |
| Kaise banti hai   | `assertQueue(name)`                        | `assertQueue(name, { arguments: { "x-queue-type": "quorum" } })`              |
| Data              | Ek node pe                                 | Raft algorithm se kai nodes pe copy (cluster mein). Ek node pe bhi chalti hai |
| Zehreele messages | Koi limit nahi, infinite loop ho sakta hai | **Delivery limit** (default 20), [chapter 07](07-failures-retry-dlq.md)       |
| Kab               | Temporary ya kam zaroori kaam              | **Zaroori jobs** (grading, ingestion)                                         |

Humare jobs ke liye **quorum queues** ka sujhaav hai. Abhi humare VM pe ek hi RabbitMQ node hai, phir bhi delivery limit wala fayda milta hai, aur aage cluster banaya to bina code badle replication bhi.

Dhyan do: queue ka type baad mein **badal nahi sakte**. Classic `grading` bana di aur ab quorum chahiye? Purani queue delete karke nayi banao. Same naam se alag settings maangoge to error aayega (chapter 09).

---

## Part 2: publisher confirms

### Problem

`sendToQueue()` turant `true` lauta deta hai. Lekin us waqt message shayad abhi tumhare process ke buffer mein hai, ya network mein. Agar usi second RabbitMQ crash ho gaya, to message gaya, aur **producer ko kabhi pata nahi chalega**.

Humare project mein: web ne student ko bol diya "grading ho rahi hai", lekin job RabbitMQ tak pahuncha hi nahi. Student intezaar karta reh jaayega.

### Ilaaj: confirm channel

`createConfirmChannel()` se bana channel har message ke liye RabbitMQ se ek **confirm** maangta hai: "haan, mil gaya, aur (persistent hai to) disk pe likh bhi diya."

### Experiment: `05-confirms.ts`

Isme ek **jaal** bhi hai. Dhyan se dekhna.

```ts
import { connect } from "amqplib";

const URL = process.env.RABBITMQ_URL ?? "amqp://app:app@localhost:5672";

const connection = await connect(URL);
const channel = await connection.createConfirmChannel(); // confirm mode ON

// Ek exchange jisse koi queue judi hi nahi hai
await channel.assertExchange("demo.orphan", "direct", { durable: true });

channel.on("return", (msg) => {
  console.log(
    `[return] broker ne wapas bheja: "${msg.content.toString()}" (koi queue match nahi hui)`,
  );
});

// 1) Normal publish: broker confirm karta hai, lekin message chupchaap gayab
channel.publish("demo.orphan", "nobody", Buffer.from("A"));
await channel.waitForConfirms();
console.log('A: confirm aaya... lekin "A" kisi queue mein gaya hi nahi');

// 2) mandatory: true -> unroutable message 'return' event se wapas aata hai
channel.publish("demo.orphan", "nobody", Buffer.from("B"), { mandatory: true });
await channel.waitForConfirms();
console.log("B: confirm bhi aaya, aur 'return' bhi");

// 3) Har message ka apna confirm (callback style)
await channel.assertQueue("hello", { durable: true });
channel.sendToQueue("hello", Buffer.from("C"), { persistent: true }, (err) => {
  console.log(err ? "C: broker ne NACK kiya" : "C: broker ne save karke confirm kiya");
});
await channel.waitForConfirms();

await channel.purgeQueue("hello");
await connection.close();
```

Asli output:

```
A: confirm aaya... lekin "A" kisi queue mein gaya hi nahi
[return] broker ne wapas bheja: "B" (koi queue match nahi hui)
B: confirm bhi aaya, aur 'return' bhi
C: broker ne save karke confirm kiya
```

### Jaal: confirm ≠ "kisi queue mein pahuncha"

Message **A** dekho. RabbitMQ ne confirm kiya, phir bhi message **kahin nahi gaya**. Confirm ka matlab hai "maine le liya." Lekin exchange ko koi matching queue nahi mili, to RabbitMQ ne message **chupchaap phenk diya**.

Ye kab hota hai? Jab queue abhi bani nahi, ya binding galat hai, ya routing key mein typo hai (`grade.shortanswer` vs `grade.short_answer`). Production mein bina kisi error ke jobs gayab hote rehte hain.

Bachne ke teen tareeke:

1. **`mandatory: true`** (message B): koi queue nahi mili to RabbitMQ message wapas bhejta hai (`return` event). Tum log kar sakte ho ya error de sakte ho.
2. **Startup pe topology banao:** producer bhi start hote hi exchange, queues aur bindings `assert` kare (chapter 09).
3. **Alternate exchange:** exchange pe ek "baaki sab yahan" exchange set karna. Advanced hai, abhi zaroori nahi.

### Confirm ka kharcha

Har message ke baad `await waitForConfirms()` = har message pe ek round-trip, yaani dheema. Kai messages bhejne hon to sab bhejo, phir **ek baar** `waitForConfirms()`. Humare grading mein ek request = ek job hai, to seedha ek confirm theek hai.

---

## Humare project mein iska matlab

Revision engine ka flow (`05-review-pipeline.md` §8.3): student short answer submit karta hai → web `review_pending` row likhta hai → `grade.short_answer` publish karta hai → `202` lautata hai.

- Publish **confirm channel** se karo. Confirm na aaye to student ko "grading ho rahi hai" mat bolo.
- Spec ka niyam: "RabbitMQ down → short answers ke liye `503`, baaki sab chalta rahe." Confirm fail = 503 ka signal.
- Queues `durable`, messages `persistent`, job queues **quorum**.

---

## Khud karke dekho

1. `05-durability.ts` mein `persistent: true` hata do (saare transient), restart karo. Queue bachegi, messages nahi.
2. `05-confirms.ts` mein `demo.orphan` exchange se `hello` queue bind karo (`channel.bindQueue("hello", "demo.orphan", "nobody")`) aur dobara chalao. Ab `return` aana band ho jaayega.
3. Dashboard → **Queues and Streams** → **Add a new queue** → Type: **Quorum** wala dropdown dekho. Classic aur quorum queue ke detail pages ka farak dekho.

Agla chapter: [06: Exchanges aur routing](06-exchanges-routing.md)
