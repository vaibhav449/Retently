# 04: Work queues: kaam baantna, ack, prefetch

Ek queue, **kai workers**. Ye RabbitMQ ka sabse common use hai, aur humare grading worker ka bhi yahi model hai.

```
                          ┌──▶ worker A
 producer ──▶ [ grading ] ┤
                          └──▶ worker B
```

Is pattern ko **competing consumers** kehte hain. Workers ek dusre se "compete" karte hain. Har message **sirf ek** worker ko milta hai, dono ko nahi.

---

## Code

### Producer: `04-new-task.ts`

```ts
import { connect } from "amqplib";

const URL = process.env.RABBITMQ_URL ?? "amqp://app:app@localhost:5672";
const count = Number(process.argv[2] ?? 6);

const connection = await connect(URL);
const channel = await connection.createChannel();
await channel.assertQueue("grading", { durable: true });

for (let i = 1; i <= count; i++) {
  const job = { reviewId: `rev-${i}`, answer: "Mitochondria cell ka powerhouse hai", workMs: 1000 };
  channel.sendToQueue("grading", Buffer.from(JSON.stringify(job)), {
    persistent: true,
    contentType: "application/json",
  });
}
console.log(`[producer] ${count} grading jobs bheje`);

await channel.close();
await connection.close();
```

### Worker: `04-worker.ts`

```ts
import { setTimeout as sleep } from "node:timers/promises";
import { connect, type ConsumeMessage } from "amqplib";

const URL = process.env.RABBITMQ_URL ?? "amqp://app:app@localhost:5672";
const name = process.argv[2] ?? "worker";

const connection = await connect(URL);
const channel = await connection.createChannel();
await channel.assertQueue("grading", { durable: true });
await channel.prefetch(1); // ek waqt pe sirf 1 bina-ack wala message

async function handle(msg: ConsumeMessage) {
  const job = JSON.parse(msg.content.toString()) as { reviewId: string; workMs: number };
  const again = msg.fields.redelivered ? " (REDELIVERED)" : "";
  console.log(`[${name}] grading ${job.reviewId}${again}`);
  await sleep(job.workMs); // asli zindagi mein: LLM call
  channel.ack(msg);
  console.log(`[${name}] done ${job.reviewId}`);
}

console.log(`[${name}] ready`);
await channel.consume("grading", (msg) => {
  if (msg !== null) void handle(msg);
});
```

> **`void handle(msg)` kyun?** `handle` ek async function hai (Promise lautata hai), lekin `consume` ko us Promise se koi matlab nahi. `void` likh ke hum saaf karte hain ki result jaan-boojh ke chhoda hai. Humare repo ka ESLint (`no-misused-promises`) bina `void` ke error deta hai. `prefetch(1)` ka matlab neeche hai.

## Chalao: do workers, 6 jobs

Teen terminals:

```bash
pnpm tsx 04-worker.ts A      # terminal 1
pnpm tsx 04-worker.ts B      # terminal 2
pnpm tsx 04-new-task.ts 6    # terminal 3
```

Asli output:

```
--- worker A:            --- worker B:
[A] grading rev-1        [B] grading rev-2
[A] grading rev-3        [B] grading rev-4
[A] grading rev-5        [B] grading rev-6
```

RabbitMQ ne messages **baari-baari** baante: A, B, A, B... Isko **round robin** kehte hain. 6 jobs × 1 second = akela worker 6 second leta, do workers ne 3 second mein kar diya. Speed badhani hai? Teesra worker chalao. **Producer ka code zero change.**

---

## Ack: asli taakat yahan hai

Chapter 03 mein ack ka swaad liya tha. Ab use asli mein crash karke dekhte hain. Ye worker message leta hai aur **ack karne se pehle** mar jaata hai:

### `04-crash-worker.ts`

```ts
import { connect } from "amqplib";

const URL = process.env.RABBITMQ_URL ?? "amqp://app:app@localhost:5672";

const connection = await connect(URL);
const channel = await connection.createChannel();
await channel.assertQueue("grading", { durable: true });
await channel.prefetch(1);

await channel.consume("grading", (msg) => {
  if (msg === null) return;
  const job = JSON.parse(msg.content.toString()) as { reviewId: string };
  console.log(`[crashy] mila ${job.reviewId}... aur ack se pehle CRASH`);
  process.exit(1); // ack kabhi nahi hua
});
```

Experiment (asli output):

```
$ pnpm tsx 04-new-task.ts 1
[producer] 1 grading jobs bheje

$ pnpm tsx 04-crash-worker.ts
[crashy] mila rev-1... aur ack se pehle CRASH

$ rmq list_queues name messages_ready messages_unacknowledged
grading   1   0          ← message wapas READY mein. Kho nahi gaya!

$ pnpm tsx 04-worker.ts C
[C] ready
[C] grading rev-1 (REDELIVERED)
[C] done rev-1
```

Kya hua, step by step:

```
 t=0  rev-1 ──deliver──▶ crashy        queue: Ready 0, Unacked 1
 t=1  crashy mar gaya (connection toota)
      RabbitMQ: "iska ack to aaya hi nahi"  queue: Ready 1, Unacked 0
 t=2  C aaya  ──deliver──▶ C (redelivered: true)
 t=3  C ne ack kiya                    queue: khaali
```

> Setup ke time ek galti se yahi baat dobara sabit hui. Test mein workers ko 5 second baad zabardasti band kar diya, jabki unke haath mein jobs thi. Jo jobs aadhi-adhuri thi, woh sab queue mein wapas aa gayi aur agle worker ko `REDELIVERED` ke saath mili. RabbitMQ ne ek bhi job nahi khoyi.

### Ack ka sunehra niyam

**Ack tab karo jab kaam sach mein pakka ho jaaye** (DB mein likha gaya, result save ho gaya). Uske pehle nahi.

| Kab ack kiya            | Crash hua to?                                   | Naam          |
| ----------------------- | ----------------------------------------------- | ------------- |
| Kaam se **pehle**       | Job **hamesha ke liye gaya**                    | at-most-once  |
| Kaam ke **baad** (sahi) | Job **dobara chalega** (duplicate ho sakta hai) | at-least-once |

Hum hamesha **at-least-once** chunte hain: job khone se achha hai ki kabhi-kabhi do baar chale. Lekin iska matlab hai ki tumhara code duplicate jhel sake. Isko **idempotency** kehte hain ([chapter 08](08-idempotency-ordering.md)). `msg.fields.redelivered === true` ek ishaara hai: "ye shayad pehle bhi kisi ke paas gaya tha, dhyan se."

### Ack bhoolna bhi bug hai

Agar code kisi raaste pe ack karna bhool gaya (jaise kisi `if` mein `return` kar diya), to message hamesha **Unacked** pada rahega. RabbitMQ ek time limit (consumer timeout, default 30 minute) ke baad us channel ko hi band kar deta hai. Har raaste pe `ack` ya `reject` hona chahiye.

---

## Prefetch: dheema worker wali problem

### Problem

By default RabbitMQ consumers ko messages **bina kisi limit** ke push karta hai, baari-baari se, chahe worker dheema ho ya tez. Socho ek worker dheema hai (500 ms per job) aur ek tez (50 ms):

```
Bina prefetch:
  slow worker ka buffer:  [1][3][5][7][9][11][13][15][17][19]   ← 10 jobs ka dher, dheere-dheere
  fast worker ka buffer:  [2][4][6][8][10]...  jaldi khatam, phir KHAALI baitha hai
```

Tez worker 0.5 second mein free ho jaata hai, lekin baaki jobs pehle hi dheeme worker ke buffer mein pahunch chuki hain. Woh unhe chheen nahi sakta.

### Experiment: `04-prefetch-race.ts`

Dono workers ek hi process mein (do channels), 20 jobs:

```ts
import { setTimeout as sleep } from "node:timers/promises";
import { connect } from "amqplib";

const URL = process.env.RABBITMQ_URL ?? "amqp://app:app@localhost:5672";
const prefetch = Number(process.argv[2] ?? 0); // 0 = koi limit nahi
const TOTAL = 20;

const connection = await connect(URL);
const setup = await connection.createChannel();
await setup.assertQueue("race", { durable: true });
await setup.purgeQueue("race");

const counts = { slow: 0, fast: 0 };
let done = 0;
const { promise: allDone, resolve: finish } = Promise.withResolvers<void>();

// Har worker ek waqt pe ek hi job karta hai (jaise asli worker), isliye jobs ek chain mein
async function startWorker(name: "slow" | "fast", workMs: number) {
  const ch = await connection.createChannel();
  if (prefetch > 0) await ch.prefetch(prefetch);
  let chain = Promise.resolve();
  await ch.consume("race", (msg) => {
    if (msg === null) return;
    chain = chain.then(async () => {
      await sleep(workMs);
      counts[name]++;
      ch.ack(msg);
      if (++done === TOTAL) finish();
    });
  });
}

await startWorker("slow", 500);
await startWorker("fast", 50);

const started = Date.now();
for (let i = 0; i < TOTAL; i++) setup.sendToQueue("race", Buffer.from(String(i)));
await allDone;

const seconds = ((Date.now() - started) / 1000).toFixed(1);
console.log(
  `prefetch=${prefetch || "unlimited"} -> slow: ${counts.slow}, fast: ${counts.fast}, total: ${seconds}s`,
);
await connection.close();
```

Asli output:

```
$ pnpm tsx 04-prefetch-race.ts 0
prefetch=unlimited -> slow: 10, fast: 10, total: 5.1s

$ pnpm tsx 04-prefetch-race.ts 1
prefetch=1 -> slow: 3, fast: 17, total: 1.5s
```

**Ek line ka badlaav, 3.4 guna tez.** `prefetch(1)` bolta hai: "is worker ke haath mein ek waqt pe **sirf 1** bina-ack wala message ho. Ack aayega tabhi agla doonga." To jo worker jaldi free hota hai, woh zyada kaam leta hai. Isko **fair dispatch** kehte hain.

```
prefetch(1):
  slow:  [1]......(500ms)......[4]......(500ms)......[13]     → 3 jobs
  fast:  [2][3][5][6][7][8][9][10][11][12][14]...             → 17 jobs
```

### Node mein prefetch ka doosra kaam: concurrency ki limit

Node async hai. Bina prefetch ke tumhara `consume` callback **har aane wale message ke liye turant** chalega. Matlab 50 messages aaye to `handle()` 50 baar **ek saath** shuru hoga: 50 LLM calls parallel, rate limit, memory phat jaayegi.

To Node worker mein prefetch = **"ek saath max kitne jobs"**:

| Kaam ka type                         | Prefetch kitna |
| ------------------------------------ | -------------- |
| Bhaari aur dheema (LLM grading, PDF) | 1 se 5         |
| Halka aur tez (DB update, email)     | 10 se 50       |

Shuru 1 se karo, phir naap ke badhao. Prefetch **channel** pe lagta hai: `ch.prefetch(n)` us channel ke saare consumers pe.

---

## Error handling ki pehli parat

Upar ke worker mein agar `JSON.parse` fail ho ya LLM call error de, to Promise reject hogi aur koi use pakdega nahi. Hamesha `try/catch` lagao:

```ts
async function handle(msg: ConsumeMessage) {
  try {
    const job = JSON.parse(msg.content.toString()) as { reviewId: string };
    await gradeAnswer(job); // kuch bhi jo fail ho sakta hai
    channel.ack(msg);
  } catch (err) {
    console.error(`[${name}] fail`, err);
    channel.reject(msg, false); // abhi ke liye: message hata do
  }
}
```

`reject(msg, false)` abhi message ko bas hata deta hai. Fail hone pe **retry** kaise karein, aur baar-baar fail hone wale messages kahan bhejein, ye [chapter 07](07-failures-retry-dlq.md) ka poora topic hai.

---

## Khud karke dekho

1. **Teen workers:** A, B, C chalao aur 9 jobs bhejo. Har ek ko 3 milne chahiye.
2. **Beech mein maaro:** A, B chalao, 6 jobs bhejo, aur A ko pehli job ke beech `Ctrl+C` karo. A ki adhuri job B ko `(REDELIVERED)` ke saath milegi.
3. **Prefetch hatao:** `04-worker.ts` se `prefetch(1)` hatao, `workMs` ko 5000 karo, ek worker chalao aur 5 jobs bhejo. Dekho ki saari 5 ek saath "grading" print karti hain, kyunki Node ne sab ek saath shuru kar diya. Phir prefetch wapas lagao.
4. Dashboard → **Channels** tab: prefetch wale channel pe **Prefetch** column mein 1 dikhega, aur Unacked kabhi 1 se upar nahi jaayega.

Agla chapter: [05: Durability aur confirms](05-durability-confirms.md)
