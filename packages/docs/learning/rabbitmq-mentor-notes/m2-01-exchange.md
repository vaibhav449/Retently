# Module 2, Lesson 1: Exchange (Message Queue Tak Kaise Pahunchta Hai)

> **Status:** ✅ Aage badh gaye (quiz ke answers nahi diye)
> **Pichla lesson:** [m1-05-why-rabbitmq-and-module-1-revision.md](m1-05-why-rabbitmq-and-module-1-revision.md) · **Agla:** [m2-02-binding-and-routing-key.md](m2-02-binding-and-routing-key.md)

**Module 2 ka plan (Core Architecture):**

| Lesson      | Topic                                          |
| ----------- | ---------------------------------------------- |
| **L1 (ye)** | Exchange                                       |
| L2          | Binding aur routing key                        |
| L3          | Connection, channel aur virtual host           |
| L4          | Message ka poora lifecycle + Module 2 revision |

Module 1 mein "exchange" sirf ek preview tha. Ab uska asli kaam samajhte hain.

---

## A. Problem Statement

Ab tak diagram mein hum ek seedha teer banate rahe: **Producer → Queue → Consumer**. Par RabbitMQ mein producer queue ko **seedha nahi** bhejta. Beech mein ek **exchange** hota hai. Official tutorial: _"the producer can only send messages to an exchange."_

Ye beech ka step kyun? Teen asli problems hain jo seedhe-queue model mein aati hain:

1. **Producer ko queue ka naam hardcode karna padta.** Kal queue ka naam badla, ya doosri queue jodi, to producer ka code badlo.
2. **Ek message kai queues tak** pahunchana ho (Lesson 4 ka pub/sub), to producer ko har queue ko alag-alag bhejna padta.
3. **Alag type ke messages alag queues mein** jaane chahiye (jaise bhaari kaam aur halka kaam), to routing ka logic kahan rahe? Producer mein? Wo to sirf kaam bhejna jaanta hai, ye faisla nahi.

Jawab: ye **routing ka faisla ek alag jagah** rakho, jo producer aur queue dono se alag ho. Wo jagah hai **exchange**.

## B. Intuition: Post Office ka Sorting Room

Tum chitthi seedha kisi ke letterbox mein nahi daalte. Tum use **post box** mein daalte ho, jahan se wo **sorting room** jaati hai. Sorting room lifafe ka **pin code** dekhta hai aur chitthi sahi ilaake ke box mein bhej deta hai.

| Post office                             | RabbitMQ                                    |
| --------------------------------------- | ------------------------------------------- |
| Chitthi daalne ka post box              | Producer message **exchange** ko bhejta hai |
| Sorting room                            | **Exchange** (routing ka faisla yahan)      |
| Lifafe par pin code                     | **Routing key** (message ka label)          |
| Sorting ke niyam ("110xxx → Delhi box") | **Bindings** (exchange ke niyam)            |
| Ilaake ka letterbox                     | **Queue**                                   |

Do khaas baatein:

- Sorting room chitthiyan **jama nahi karta**, wo bas chhant ke aage bhej deta hai. Jama hoti hain letterbox (queue) mein.
- Bhejne wale ko ye **pata nahi** hota ki chitthi kis box mein gayi. Use bas pin code likhna aata hai.

## C. Technical Explanation

### 1. Exchange kya hai

Official docs: exchanges _"are AMQP 0-9-1 entities where messages are sent to."_ Wo ek message lete hain aur use _"zero or more queues"_ mein route karte hain. Docs ye bhi kehte hain ki ek nayi declare ki hui exchange _"an empty named routing table"_ hoti hai.

Yaani exchange ek **routing table** hai, storage nahi. Docs "store nahi karta" seedha nahi likhte, par "routing table" wording aur AMQP model se yehi matlab nikalta hai. **Messages queue mein rehte hain, exchange mein nahi.**

Exchange ka kaam teen cheezon se hota hai:

1. Message ki **routing key** (producer ne lagayi, ek label jaisi)
2. Exchange ka **type** (routing ka tareeka)
3. **Bindings** (queue aur exchange ke beech ke niyam, Lesson 2 mein poora)

### 2. Exchange ke attributes

Docs ke hisaab se exchange declare karte waqt ye batate hain:

| Attribute       | Matlab                                                     |
| --------------- | ---------------------------------------------------------- |
| **Name**        | Exchange ka naam                                           |
| **Type**        | Routing ka tareeka (neeche dekho)                          |
| **Durability**  | Broker restart ke baad bhi exchange rahe ya nahi           |
| **Auto-delete** | _"exchange is deleted when last queue is unbound from it"_ |
| **Arguments**   | Optional, plugins aur broker-specific features ke liye     |

Queue ki tarah **exchange bhi declare** karna padta hai (amqplib mein `assertExchange`) pehle use karne se.

### 3. Chaar exchange types (naam abhi, detail Module 4 mein)

| Type        | Routing ka tareeka (ek line)            |
| ----------- | --------------------------------------- |
| **Direct**  | Routing key bilkul match ho to          |
| **Fanout**  | Sab bound queues ko, routing key ignore |
| **Topic**   | Routing key ka pattern match (`*`, `#`) |
| **Headers** | Message ke headers par match            |

Lesson 4 ka pub/sub wala fanout exchange inhi mein se ek tha.

### 4. Default exchange: chhupa hua exchange

Docs: _"a direct exchange with no name (empty string) pre-declared by the broker."_ Aur: _"every queue that is created is automatically bound to it with a routing key which is the same as the queue name."_

Isse ek convenience milti hai: tum **sirf queue ka naam** de kar "seedha" queue mein bhej sakte ho. Isliye Lesson 3 ka `sendToQueue("image.resize", ...)` kaam kar gaya. Wo asal mein ye hai:

```
channel.sendToQueue("hello", body)        ← shortcut
   ≈  channel.publish("", "hello", body)  ← default exchange "" + routing key = queue ka naam
```

Exchange hamesha hota hai, bas kabhi chhupa rehta hai. Chhote kaam ke liye ye shortcut theek hai. Par jaise hi **routing ya pub/sub** chahiye, tumhe apni exchange banani padti hai.

### 5. Agar message kisi queue tak nahi pahunch sakta (unroutable)

Exchange ne binding dekhi, koi queue match nahi hui. Tab? Docs: message _"is either dropped or returned to the publisher"_, jo **publisher ne jo attributes set kiye hain** unpar depend karta hai. Default mein message **chupchap drop** ho jaata hai. (AMQP mein ise controlled karne wale flag ko `mandatory` kehte hain. Ye docs ke exchanges page par naam se nahi likha, hum ise Module 4 aur 5 mein dekhenge.)

Ye wahi gotcha hai jo Lesson 4 mein tha: **bound queue nahi to message gaya.** Producer ko koi error nahi dikhta.

Docs ek aur tool ka zikr karte hain: **alternate exchange**, jo _"unroutable messages"_ collect kar sakta hai. Detail Module 4 mein.

## D. Visual Explanation

### 1. Exchange ke saath poori tasveer

```mermaid
flowchart LR
    P["Producer"] -->|"publish:<br/>exchange = jobs<br/>routing key = items.generate"| X
    subgraph BR["Broker (RabbitMQ)"]
        X{{"Exchange: jobs<br/>(routing table)"}}
        X -->|"binding: items.generate"| Q1[("queue: items")]
        X -->|"binding: grade.short_answer"| Q2[("queue: grading")]
    end
    Q1 --> C1["Consumer:<br/>items worker"]
    Q2 --> C2["Consumer:<br/>grading worker"]
```

Producer ko sirf **do cheezein** pata hain: exchange ka naam aur routing key. Queues ka naam use nahi pata.

### 2. Routing ka faisla, step by step

```mermaid
sequenceDiagram
    participant P as Producer
    participant X as Exchange "jobs"
    participant Q1 as queue "items"
    participant Q2 as queue "grading"

    P->>X: publish (routing key = items.generate)
    X->>X: bindings check karta hai
    X->>Q1: binding match, message rakha
    Note over X,Q2: grading ki binding match nahi hui, skip

    P->>X: publish (routing key = unknown.key)
    X->>X: koi binding match nahi
    Note over X: unroutable: drop (ya publisher ko wapas,<br/>agar usne aisa maanga ho)
```

### 3. Default exchange ka raaz

```
Tum likhte ho:                 Asal mein hota hai:

sendToQueue("hello", msg)  →   publish(exchange = "",        ← default exchange
                                       routingKey = "hello",  ← queue ka naam
                                       msg)
                               "hello" queue is exchange se auto-bound hai
                               (routing key = "hello"), isliye message wahin pahunchta hai.
```

## E. Practical Example

Order system, apni exchange ke saath (sketch, asli code Module 9 mein):

```ts
// Exchange declare karo (queue ki tarah, pehle exist karna chahiye)
await channel.assertExchange("orders", "direct", { durable: true });

// Producer: exchange ko bhejta hai, queue ko nahi
channel.publish(
  "orders", // exchange
  "order.placed", // routing key
  Buffer.from(JSON.stringify({ order_id: "ord_42" })),
  { persistent: true },
);
```

- Producer ko pata hai: exchange = `orders`, routing key = `order.placed`
- Producer ko **nahi** pata: kitni queues hain, unke naam kya hain, kitne consumers hain

Kal "loyalty" ki nayi queue bind karni ho to **producer ka ek bhi line change nahi** hoga, sirf ek nayi binding jodni hogi. Yehi exchange ka fayda hai.

## F. Connection to Your Project

### Aaj: koi exchange nahi

Pure repo mein koi exchange declare nahi hota (`assertExchange` nahi mila), aur worker sirf connect karta hai ([index.ts:10](../../../../apps/worker/src/index.ts#L10)). Ye Lesson 3 aur 4 mein bhi dekha tha.

### Docs ka plan: do exchanges

[build-plan.md:96-97](../../build-plan.md#L96-L97) ke hisaab se:

| Exchange     | Kaun publish karta hai | Routing key                                                | Kaun sunta hai |
| ------------ | ---------------------- | ---------------------------------------------------------- | -------------- |
| **`jobs`**   | `web`, `realtime`      | `ingest.requested`, `items.generate`, `grade.short_answer` | `worker`       |
| **`events`** | `worker`               | `user.<id>`                                                | `realtime`     |

(Aur [task-distribution.md:218](../../task-distribution.md#L218) mein bhi yehi: _"A `jobs` exchange carries `ingest.requested` and `items.generate`; an `events` exchange carries results."_)

### Docs ne kya decide kiya, kya baaki hai

| Decide ho chuka                    | Abhi decide **nahi** hua                |
| ---------------------------------- | --------------------------------------- |
| Exchange ke naam: `jobs`, `events` | Exchange ke **types** (direct? topic?)  |
| Routing keys ke naam               | **Queue ke naam** aur kitni queues      |
| Kaun publish, kaun consume         | Bindings                                |
|                                    | Kaun declare karega (Lesson 4 ka sawal) |

### Exchange yahan kyun kaam aata hai (mera reasoning, docs mein nahi)

Teen job types ki **lagat bahut alag** hai. `items.generate` mein ek PDF ke 90 chunks matlab 90 LLM-bhare messages. `grade.short_answer` mein ek student ka ek chhota answer, ek LLM call. Agar teeno ek hi queue mein jaayein:

```
Ek queue:    [grade][items][items][items] ...90 items...  [grade]
             → ye aakhri grading job 90 bhaari jobs ke peeche, student ka result der se

Alag queues: queue "grading": [grade][grade]        → turant
             queue "items":   [items × 90]           → apni speed se, alag workers
```

`jobs` exchange par routing key dekh kar alag queues mein bhejna isi problem ka saaf hal hai. Producer sirf routing key likhta hai (`items.generate` ya `grade.short_answer`), exchange baaki sambhalta hai. Aur har queue ke workers **alag scale** ho sakte hain (Module 7).

### `events` exchange aur `user.<id>`

Worker `ingest.completed` ko routing key `user.<id>` ke saath publish karega ([L97](../../build-plan.md#L97)). Matlab routing key mein **user ki ID** hai. Ye kaisa exchange type chahiye, aur `realtime` ki queue kaise bind hogi, ye Module 4 mein tay karenge.

### Lesson 3 ke sketches ke baare mein ek correction

Lesson 3 ke code sketches mein maine `sendToQueue` use kiya tha, jo default exchange ka shortcut hai. **Hamare project ke planned design mein shayad ye nahi hoga**, kyunki docs explicit exchanges (`jobs`, `events`) maangte hain. Wo sketches sirf producer/consumer ka idea dikhane ke liye the.

## G. Common Mistakes

1. **Exchange ko storage samajhna.** Messages exchange mein nahi rukte. Wo queue mein rukte hain. Exchange sirf routing table hai.
2. **Exchange banayi, par queue bind nahi ki.** Message unroutable, drop. Producer ko error nahi milta (default mein).
3. **Exchange aur queue ke naam ek hi cheez samajhna.** Dono alag entities hain. Aur default exchange ka naam `""` hai, kabhi-kabhi queue ke naam jaisa dikhne wala routing key confuse karta hai.
4. **Hamesha default exchange par chipke rehna.** Chhote kaam mein theek hai, par routing ya pub/sub chahiye to explicit exchange banao.
5. **Producer mein queue ka naam hardcode karna** (default exchange use karte hue). Chalega, par decoupling ka fayda kho dete ho.
6. **Routing key ko queue name samajhna.** Routing key message ka label hai. Queue ka naam queue ka naam. Sirf default exchange mein dono ek jaise kaam karte hain.

## H. Knowledge Check

1. Exchange kya karta hai, aur kya **nahi** karta (store karta hai ya nahi)? Producer seedha queue ko kyun nahi bhejta, 2 reasons batao.
2. Default exchange kya hai? `channel.sendToQueue("hello", msg)` asal mein kya karta hai (exchange aur routing key batao)?
3. **Scenario:** producer `jobs` exchange par routing key `grade.short_answer` ke saath message publish karta hai, par abhi grading worker start nahi hua aur koi queue bound nahi hai. Message ka kya hoga? Producer ko pata chalega? Isse rokne ke liye kya karoge (andaza lagao)?
4. **Project:** `jobs` ke teen types (`ingest.requested`, `items.generate`, `grade.short_answer`) ek queue mein jaayein ya alag queues mein? Ek reason ke saath batao.

---

**Same topic ka doosra take (existing notes):** [`../rabbitmq/06-exchanges-routing.md`](../rabbitmq/06-exchanges-routing.md)
