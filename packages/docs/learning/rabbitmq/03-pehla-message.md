# 03: Pehla message

Do chhote programs: ek message bhejega (producer), ek lega (consumer). Beech mein RabbitMQ ki ek queue, `hello`.

```
03-send.ts ──"Namaste RabbitMQ!"──▶ (default exchange) ──▶ [ hello ] ──▶ 03-receive.ts
```

---

## Bhejne wala: `03-send.ts`

```ts
import { connect } from "amqplib";

const URL = process.env.RABBITMQ_URL ?? "amqp://app:app@localhost:5672";

// 1. RabbitMQ se ek TCP connection kholo
const connection = await connect(URL);
// 2. Us connection ke andar ek channel (halki-phulki "lane")
const channel = await connection.createChannel();

// 3. Queue banao (agar pehle se hai to kuch nahi hota)
await channel.assertQueue("hello", { durable: true });

// 4. Message bhejo. Message hamesha bytes (Buffer) hota hai
channel.sendToQueue("hello", Buffer.from("Namaste RabbitMQ!"), { persistent: true });
console.log("[sender] bheja: Namaste RabbitMQ!");

// 5. Saaf band karo
await channel.close();
await connection.close();
```

| Line                                      | Kya ho raha hai                                                                                                                       |
| ----------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| `connect(URL)`                            | TCP connection + login (`app` / `app`)                                                                                                |
| `createChannel()`                         | Connection ke andar ek lane. Saara kaam channel pe hota hai                                                                           |
| `assertQueue("hello", { durable: true })` | "Ye queue honi chahiye." Nahi hai to banegi, hai to kuch nahi. `durable` ka matlab [chapter 05](05-durability-confirms.md) mein       |
| `sendToQueue(...)`                        | Default exchange ke through `hello` queue mein message ([chapter 02](02-mental-model.md#default-exchange-hello-world-ka-chhupa-raaz)) |
| `{ persistent: true }`                    | Message disk pe likho, taaki RabbitMQ restart ho tab bhi bache (chapter 05)                                                           |
| `channel.close()`                         | Band karne se pehle saare bheje messages sach mein RabbitMQ tak chale jaate hain                                                      |

## Lene wala: `03-receive.ts`

```ts
import { connect } from "amqplib";

const URL = process.env.RABBITMQ_URL ?? "amqp://app:app@localhost:5672";

const connection = await connect(URL);
const channel = await connection.createChannel();
await channel.assertQueue("hello", { durable: true });

console.log("[receiver] messages ka intezaar... (band karne ke liye Ctrl+C)");

await channel.consume("hello", (msg) => {
  if (msg === null) return; // server ne consumer cancel kar diya
  console.log(`[receiver] mila: ${msg.content.toString()}`);
  channel.ack(msg); // "kaam ho gaya, ab is message ko hata do"
});
```

| Line                   | Kya ho raha hai                                                                                                    |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------ |
| `consume("hello", fn)` | "Is queue ka har message mujhe bhejte raho." RabbitMQ **khud push karta hai**, tumhe baar-baar poochhna nahi padta |
| `msg === null`         | Aisa tab hota hai jab server ne consumer khud cancel kar diya (jaise kisi ne queue delete kar di)                  |
| `msg.content`          | Body, bytes (Buffer) mein. `.toString()` se text                                                                   |
| `channel.ack(msg)`     | Receipt: "kaam pakka ho gaya." Tabhi RabbitMQ message mitata hai                                                   |

Program khatam nahi hota. Consumer chalta rehta hai aur naye messages ka intezaar karta hai, jab tak `Ctrl+C` na dabao.

---

## Chalao: pehle bhejo, baad mein lo

Ye experiment jaan-boojh ke ulte order mein hai. Pehle **receiver chalaye bina** do message bhejo:

```
$ pnpm tsx 03-send.ts
[sender] bheja: Namaste RabbitMQ!
$ pnpm tsx 03-send.ts
[sender] bheja: Namaste RabbitMQ!
```

Ab queue dekho:

```
$ rmq list_queues name messages messages_ready messages_unacknowledged
name    messages  messages_ready  messages_unacknowledged
hello   2         2               0
```

Receiver tha hi nahi, phir bhi dono messages **queue mein surakshit** intezaar kar rahe hain. Ab receiver chalao:

```
$ pnpm tsx 03-receive.ts
[receiver] messages ka intezaar... (band karne ke liye Ctrl+C)
[receiver] mila: Namaste RabbitMQ!
[receiver] mila: Namaste RabbitMQ!
```

Queue ab khaali (`hello 0`). Yahi chapter 01 wala **time ka decoupling** hai: bhejne wala aur lene wala ek saath zinda nahi the, phir bhi kaam ho gaya.

---

## `assertQueue` dono taraf kyun likha?

Kyunki pata nahi kaun pehle start hoga. Producer pehle chala aur queue nahi hui, to message kahin nahi jaayega. Consumer pehle chala aur queue nahi hui, to `consume` error dega.

Dono taraf `assertQueue` likhne se jo pehle aata hai woh queue bana deta hai, aur doosre ke liye ye kuch nahi karta. Isko **idempotent** kehte hain: kitni bhi baar chalao, result ek hi. Lekin dono jagah **settings bilkul same** honi chahiye, warna error aata hai ([chapter 09](09-production-habits.md) mein asli error dikhaya hai).

---

## Ack ka pehla swaad

`channel.ack(msg)` tumhara receipt hai. Iske bina kya hota hai?

```
message diya ──▶ [ UNACKED ]  ← RabbitMQ intezaar karta rehta hai...
                     │
                     ├── ack aaya        → message delete
                     └── consumer chala gaya (Ctrl+C, crash) → message wapas READY, kisi aur ko milega
```

Ek aur option hai, `{ noAck: true }` (auto-ack): RabbitMQ message dete hi mita deta hai, receipt ka intezaar nahi karta. Tez hai, lekin agar consumer kaam ke beech crash hua to **message hamesha ke liye gaya**. Jobs (grading, ingestion) ke liye kabhi mat use karna. Agle chapter mein crash karke dikhayenge.

---

## Khud karke dekho

1. **Ack hata ke dekho:** `03-receive.ts` mein `channel.ack(msg);` line comment kar do. 2 message bhejo, receiver chalao. Dashboard → **Queues and Streams** → `hello`: **Unacked = 2** dikhega. Ab receiver `Ctrl+C` se band karo, aur dashboard refresh karo. Dono wapas **Ready** mein. RabbitMQ ne unhe khone nahi diya.
2. Ack wapas lagao aur receiver chalao. Dono messages dobara milenge.
3. **Dashboard se message bhejo:** `hello` queue page pe **Publish message** section mein kuch likh ke publish karo. Chalta hua receiver use turant dikha dega.
4. Do receivers alag-alag terminals mein chalao aur 4 message bhejo. Kise kya mila? Iska jawab agle chapter ka topic hai.

Agla chapter: [04: Work queues, ack, prefetch](04-work-queues-ack-prefetch.md)
