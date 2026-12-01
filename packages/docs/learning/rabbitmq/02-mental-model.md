# 02: RabbitMQ ka mental model

Code se pehle naksha. Ye chapter RabbitMQ ke saare pieces ek jagah dikhata hai. Agle chapters inhi pieces ko ek-ek karke chalayenge.

---

## Pieces ek nazar mein

| Piece            | Kya hai                                                          | Daak-ghar wali misaal           |
| ---------------- | ---------------------------------------------------------------- | ------------------------------- |
| **Producer**     | Message bhejne wala program (humare liye: web app)               | Chitthi bhejne wala             |
| **Consumer**     | Message lekar kaam karne wala program (humare liye: worker)      | Chitthi paane wala              |
| **Broker**       | RabbitMQ server khud                                             | Daak-ghar                       |
| **Exchange**     | Sorting room. Producer message **yahan** deta hai, queue ko nahi | Chhantai ka kamra               |
| **Queue**        | Line jisme messages intezaar karte hain                          | Har ilaake ka letter box        |
| **Binding**      | Exchange aur queue ke beech niyam: "aise messages is queue mein" | "Pin code 110xxx → Delhi box"   |
| **Routing key**  | Message pe likha label, jaise `grade.short_answer`               | Lifafe pe likha pin code        |
| **Message**      | Data (bytes) + kuch properties                                   | Chitthi + lifafe ki details     |
| **Connection**   | App aur RabbitMQ ke beech ek TCP connection                      | Daak-ghar tak ki sadak          |
| **Channel**      | Connection ke andar ek halki "lane"                              | Sadak ki lanes                  |
| **Virtual host** | Broker ke andar alag duniya (default `/`)                        | Ek building mein alag daak-ghar |

---

## Bada diagram

```
┌──────────────── tumhara app (producer) ────────────────┐
│  connection (1 TCP connection)                          │
│    ├── channel 1:  publish("jobs", "grade.short_answer", body)
│    └── channel 2:  ...                                  │
└────────────────────────────┬────────────────────────────┘
                             │
                             ▼
┌──────────────────────── RabbitMQ (broker) ─────────────────────────┐
│                                                                     │
│                   binding: "grade.*"                                │
│  exchange "jobs" ─────────────────────▶ queue "grading" ───────────┼──▶ consumer (worker)
│        │                                                            │
│        │          binding: "ingest.*"                               │
│        └──────────────────────────────▶ queue "ingest" ────────────┼──▶ consumer (worker)
│                                                                     │
└─────────────────────────────────────────────────────────────────────┘
```

Message ka safar: producer → **exchange** → (binding ke niyam se) → **queue** → consumer.

---

## Beech mein exchange kyun? Seedha queue mein kyun nahi?

Kyunki producer ko **nahi pata hona chahiye** ki message kaun-kaun sunega.

Socho kal tumhe ek `audit` queue chahiye jo har job ki copy rakhe, debugging ke liye. Exchange ke saath bas ek nayi binding jodo: `audit ← jobs (sab kuch)`. **Producer ka code zero change.** Agar producer seedha queues mein likhta, to har nayi queue ke liye producer badalna padta.

Ye decoupling ka doosra level hai. Pehla tha time ka (chapter 01), ye hai "kaun sunega" ka.

### Default exchange: hello world ka chhupa raaz

Chapter 03 mein hum `sendToQueue("hello", ...)` likhenge, aur koi exchange nahi dikhega. Asal mein ek **bina naam ka exchange** (`""`) hota hai, jise **default exchange** kehte hain. RabbitMQ har queue ko uske naam se is exchange se jod deta hai. To:

```ts
channel.sendToQueue("hello", body);
// asal mein ye hai:
channel.publish("", "hello", body); // exchange "" + routing key = queue ka naam
```

Exchange hamesha hota hai, bas kabhi-kabhi chhupa rehta hai.

---

## Connection vs channel

```
App ═══════════════════ ek TCP connection ═══════════════════ RabbitMQ
     ├─ channel 1 ─── publishing ────────────────────────────▶
     ├─ channel 2 ─── consuming "grading" ───────────────────▶
     └─ channel 3 ─── consuming "ingest" ────────────────────▶
```

- **Connection** banana mehnga hai: TCP handshake, login, heartbeat. Highway banane jaisa.
- **Channel** sasta hai: highway pe lane bana dena. Ek connection mein kai channels.

Niyam:

1. **Ek process = ek connection** (aam taur pe).
2. **Kaam ke hisaab se alag channels:** publish ke liye ek, har consumer ke liye ek.
3. **Har message ke liye naya connection kholna = sabse common galti.** Slow bhi hai, aur RabbitMQ pe bojh bhi.
4. Channel pe koi galti hui (jaise galat settings se queue declare ki) to RabbitMQ **sirf woh channel** band karta hai, poora connection nahi. Isliye alag kaam ko alag channel pe rakhna safe hai ([chapter 09](09-production-habits.md)).

---

## Message ki anatomy

```
┌──────────────────────── message ────────────────────────┐
│ properties (lifafe pe likhi details):                    │
│   persistent:  true                 ← disk pe likho       │
│   contentType: "application/json"   ← body kis format mein│
│   messageId:   "rev-42"             ← pehchaan, tracing    │
│   headers:     { "x-attempts": 1 }  ← apni marzi ke fields │
│                                                          │
│ body (andar ki chitthi): bytes                           │
│   {"reviewId":"rev-42","itemId":"item-7"}                │
└──────────────────────────────────────────────────────────┘
```

**Body hamesha bytes hoti hai.** RabbitMQ ko farak nahi padta andar kya hai. JSON bhejne ka tareeka:

```ts
// bhejte waqt: object → string → bytes
Buffer.from(JSON.stringify({ reviewId: "rev-42" }));

// lete waqt: bytes → string → object
JSON.parse(msg.content.toString());
```

Consumer ko message ke saath kuch delivery details bhi milti hain (`msg.fields`):

| Field         | Matlab                                                                |
| ------------- | --------------------------------------------------------------------- |
| `deliveryTag` | Is channel pe is delivery ka number. Ack karte waqt yahi use hota hai |
| `redelivered` | `true` = "ye message shayad pehle kisi ko diya ja chuka hai"          |
| `exchange`    | Kis exchange se aaya                                                  |
| `routingKey`  | Kis label ke saath aaya                                               |

---

## Queue ke andar message ki zindagi

Ye diagram poore tutorial mein baar-baar kaam aayega:

```
 publish ──▶ [ READY ] ──── deliver ────▶ [ UNACKED ] ──── ack ────▶ (delete, khatam)
                ▲                              │
                │                              │ reject/nack (requeue=true)
                └──────────────────────────────┤ ya consumer crash / connection gaya
                                               │
                                               └── reject (requeue=false) ──▶ dead letter
                                                                              (chapter 07)
```

- **Ready:** queue mein hai, kisi ko diya nahi gaya.
- **Unacked:** kisi consumer ko diya gaya, uske "ho gaya" (ack) ka intezaar hai.

Dashboard ke **Queues** page pe har queue ke saamne yahi teen numbers dikhte hain: **Ready**, **Unacked**, **Total**.

---

## AMQP: RabbitMQ ki bhasha

App aur RabbitMQ ek protocol mein baat karte hain: **AMQP 0-9-1**, port **5672** pe. `amqplib` Node ke liye isi bhasha ka client hai. RabbitMQ aur bhi bhashayein bolta hai (AMQP 1.0, MQTT, STOMP, Streams), lekin hum 0-9-1 hi use karenge. Wahi `amqplib` aur `apps/worker` use karte hain.

Dashboard alag port pe hai: **15672** (HTTP).

---

## Dashboard tour (5 minute)

http://localhost:15672 kholo (`app` / `app`):

| Tab                    | Kya dikhta hai                                                                                             |
| ---------------------- | ---------------------------------------------------------------------------------------------------------- |
| **Overview**           | Kitne messages aa rahe/ja rahe hain (graphs), total queued messages                                        |
| **Connections**        | Kaun-kaun se apps connected hain                                                                           |
| **Channels**           | Har connection ke channels, unke unacked messages                                                          |
| **Exchanges**          | Saare exchanges. Kuch built-in pehle se hain: `(AMQP default)`, `amq.direct`, `amq.topic`, `amq.fanout`... |
| **Queues and Streams** | Saari queues: Ready / Unacked / Total. Queue pe click karke messages bhi dekh sakte ho (**Get messages**)  |
| **Admin**              | Users, virtual hosts, permissions                                                                          |

---

## Khud karke dekho

1. Dashboard kholo → **Exchanges** tab. `(AMQP default)` dhoondho. Yahi woh bina naam ka exchange hai jo `sendToQueue` use karta hai.
2. **Queues and Streams** tab abhi khaali (ya lagbhag khaali) hoga. Agle chapter ke baad yahan `hello` queue dikhegi.
3. Apne shabdon mein likho: "exchange aur queue mein farak kya hai?" Ek line mein likh sako, to aage badho.

Agla chapter: [03: Pehla message](03-pehla-message.md)
