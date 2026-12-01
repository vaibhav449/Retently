# Module 2, Lesson 2: Binding aur Routing Key

> **Status:** ✅ Aage badh gaye (quiz ke answers nahi diye)
> **Pichla lesson:** [m2-01-exchange.md](m2-01-exchange.md) · **Agla:** [m2-03-connection-channel-vhost.md](m2-03-connection-channel-vhost.md)

---

## A. Problem Statement

Lesson 1 mein humne kaha: exchange ek **routing table** hai. Par sawal bache hain:

1. Is table ki **entries kaun likhta hai**, aur kaise?
2. Exchange ko kaise pata chalta hai ki **ye message kis queue ka hai**?
3. Log kabhi "routing key" bolte hain, kabhi "binding key". **Ek hi cheez hai ya do?**

Jawab: **binding** (table ki entry) aur **routing key** (message ka label). Aur "binding key" wahi routing key hai, bas binding ki taraf se dekhi hui.

## B. Intuition: Sorting Room ki Rulebook

Post office ka sorting clerk ek **rulebook** rakhta hai:

```
Rule 1: pin code 110xxx  →  Delhi ka box
Rule 2: pin code 400xxx  →  Mumbai ka box
```

Aur har lifafe par ek **pin code** likha hota hai.

| Post office                       | RabbitMQ                      | Kisne likha                                              |
| --------------------------------- | ----------------------------- | -------------------------------------------------------- |
| Lifafe par pin code               | **Routing key** (message par) | Bhejne wala (producer), publish ke waqt                  |
| Rulebook ki ek line               | **Binding**                   | Letterbox wala (queue ka owner/subscriber), bind ke waqt |
| Rule mein likha pin code          | **Binding key**               | Wahi subscriber                                          |
| Clerk ka lifafa ko rule se milana | Exchange ka matching          | Broker, type ke hisaab se                                |

Clerk lifafe ka pin code uthata hai, rulebook mein dhundhta hai, aur jis box ka rule match ho usme daal deta hai.

## C. Technical Explanation

### 1. Binding

Official tutorial: binding _"a relationship between an exchange and a queue."_ Matlab queue keh rahi hai: **"mujhe is exchange ke messages chahiye."** Docs ke concepts page ke words mein: _"Bindings are rules that exchanges use (among other things) to route messages to queues."_

Binding banane ka call (amqplib, official tutorial se):

```ts
channel.bindQueue(queueName, exchangeName, bindingKey);
//                 ↑ kaunsi queue  ↑ kaunsi exchange  ↑ kis key par
```

Ye Lesson 4 ke "subscribe = bind + consume" ka **bind** wala hissa hai.

### 2. Routing key vs binding key

|                     | Routing key                            | Binding key                                                                            |
| ------------------- | -------------------------------------- | -------------------------------------------------------------------------------------- |
| Kahan lagi hoti hai | **Message** par                        | **Binding** par                                                                        |
| Kaun set karta hai  | Producer, `publish()` ke waqt          | Subscriber, `bindQueue()` ke waqt                                                      |
| Kab                 | Har message ke saath                   | Ek baar, setup mein                                                                    |
| Naam                | Dono ek hi cheez hain, alag roles mein | Docs: routing key ko binding context mein _"sometimes referred to as the binding key"_ |

Exchange har message ke liye ye karta hai:

```
message ki routing key   ==?==   har binding ki binding key
                         (kaise compare kare, ye exchange ke TYPE par depend karta hai)
```

### 3. Compare karne ka tareeka exchange type par depend karta hai

Tutorial: binding key ka matlab _"depends on the exchange type."_

| Exchange type | Binding key ka use                                                                      |
| ------------- | --------------------------------------------------------------------------------------- |
| **Direct**    | **Bilkul barabar** hona chahiye. Docs: _"the exchange routes it to the queue if K = R"_ |
| **Fanout**    | **Ignore** hoti hai. Tutorial: _"simply ignored its value"_                             |
| **Topic**     | Pattern match (`*`, `#`), Module 4                                                      |
| **Headers**   | Headers par match, key use nahi hoti                                                    |

Docs ye bhi kehte hain ki routing key binding par ek **filter** jaisi kaam karti hai.

Direct exchange _"exact match"_ ka matlab hai ki ek character ka bhi fark match tod deta hai. `items.generate` aur `items.generated` alag keys hain.

### 4. Bindings many-to-many hote hain

Official tutorial ke examples se (verified):

**Ek queue, kai keys:** ek queue ko do bindings se jodo (jaise `black` aur `green`), to dono keys ke messages us queue mein aayenge.

**Kai queues, ek hi key:** ye allowed hai, aur tab direct exchange _"will behave like `fanout`"_: message **har matching queue** mein jaata hai.

```
Direct exchange, binding key = "order.placed" dono queues par:

                       ┌─ binding "order.placed" ─▶ queue "email"
publish("order.placed")│
                       └─ binding "order.placed" ─▶ queue "analytics"
→ dono ko copy milti hai (fanout jaisa)
```

### 5. Binding kab banti hai matter karta hai

Binding ek **nishchit waqt par** banti hai. Uske **baad** ke messages us queue mein jaate hain. Purane nahi. Ye wahi "late subscriber" wali baat hai (Lesson 4).

### 6. Match nahi hua to?

Tutorial: jis routing key ki koi binding match nahi karti, wo message _"discarded"_ ho jaata hai. Ye Lesson 1 ka unroutable case hai. Producer ki typo ya subscriber ki missing binding, dono ka natija chupchap drop.

## D. Visual Explanation

### 1. Direct exchange, teen queues, ek audit queue

```mermaid
flowchart LR
    P["Producer"] -->|"routing key chunti hai"| X
    subgraph BR["Broker"]
        X{{"Exchange: jobs<br/>(direct)"}}
        X -->|"binding key =<br/>ingest.requested"| Q1[("queue: ingest")]
        X -->|"binding key =<br/>items.generate"| Q2[("queue: items")]
        X -->|"binding key =<br/>grade.short_answer"| Q3[("queue: grading")]
        X -.->|"3 bindings:<br/>teeno keys"| Q4[("queue: audit")]
    end
```

`audit` queue ke teen bindings hain (ek queue, kai keys). Baaki queues ka ek-ek.

### 2. Routing key aur binding key ek jagah

```
Producer:    publish( exchange = "jobs",  routingKey = "items.generate", body )
                                                 │
                                                 ▼
Exchange:                 routingKey  ==?==  bindingKey      (direct: bilkul barabar)
                                                 ▲
                                                 │
Subscriber:  bindQueue( queue = "items",  exchange = "jobs",  bindingKey = "items.generate" )
```

### 3. Binding ka waqt matter karta hai

```mermaid
sequenceDiagram
    participant P as Producer
    participant X as Exchange "events"
    participant Q as queue "loyalty"

    P->>X: m1 (routing key = order.placed)
    Note over X: loyalty ki abhi koi binding nahi,<br/>m1 us queue tak nahi gaya
    Q->>X: bindQueue("loyalty", "events", "order.placed")
    P->>X: m2 (routing key = order.placed)
    X->>Q: m2 pahunchta hai
    Note over Q: m1 kabhi nahi milega
```

## E. Practical Example

`jobs` exchange par teen queues aur ek audit queue (sketch, asli code Module 9 mein):

```ts
await channel.assertExchange("jobs", "direct", { durable: true });

// Har job type ki apni queue, ek binding key
await channel.assertQueue("items", { durable: true });
await channel.bindQueue("items", "jobs", "items.generate");

// Audit queue: ek queue, teen bindings (ek queue, kai keys)
await channel.assertQueue("audit", { durable: true });
for (const key of ["ingest.requested", "items.generate", "grade.short_answer"]) {
  await channel.bindQueue("audit", "jobs", key);
}
```

Ab ye table dekho. Har publish ka routing key aur kaun-kaun si queue ko copy milti hai:

| publish ki routing key   | `ingest` | `items` | `grading` | `audit`             |
| ------------------------ | -------- | ------- | --------- | ------------------- |
| `ingest.requested`       | ✅       |         |           | ✅                  |
| `items.generate`         |          | ✅      |           | ✅                  |
| `grade.short_answer`     |          |         | ✅        | ✅                  |
| `items.generated` (typo) |          |         |           | **kuch nahi, drop** |

Dhyan do: `audit` ko **producer ke code mein ek line badle bina** sab messages mil gaye. Ye exchange + binding ki taakat hai. (Teen bindings likhna thoda bhaari hai. Module 4 mein topic exchange ka `#` ek hi binding mein ye kar dega.)

## F. Connection to Your Project

### Aaj: koi binding nahi

`bindQueue` kahin nahi hai, kyunki koi queue ya exchange hi nahi hai ([index.ts:10](../../../../apps/worker/src/index.ts#L10) sirf connect karta hai).

### `jobs` exchange: bindings ka natural fit

Docs ne `jobs` ke teen routing keys likhi hain: `ingest.requested`, `items.generate`, `grade.short_answer` ([build-plan.md:96](../../build-plan.md#L96)). Teen keys, har ek ek hi job type ke liye. Ye **direct exchange ka classic use-case** lagta hai: har queue apni ek key se bind ho. (Ye mera reasoning hai. Docs ne exchange type abhi decide nahi kiya.)

### `events` exchange: yahan binding sochne wali baat hai

Docs: worker `events` exchange par routing key **`user.<id>`** ke saath publish karega, aur `realtime` use consume karega ([build-plan.md:97-98](../../build-plan.md#L97-L98)).

Socho: `realtime` ko **saare users** ke events chahiye. Lekin routing key har user ke liye **alag** hai (`user.1`, `user.2`, `user.3`...). Direct exchange mein har key ke liye **ek alag binding** chahiye hoti, aur users to badhte rehte hain. Ye practical nahi lagta.

Iske do raaste ho sakte hain (ye dono mera andaza hain, Module 4 mein tolenge):

1. **Pattern wali binding** (topic exchange, `user.*`): ek binding sab users ko cover karti hai
2. **Fanout** + consumer mein filter: routing key ignore, sab events aayenge, `realtime` khud user ke hisaab se aage bhejega

### Routing key vs `type`: do alag labels

Docs ke table mein events ke naam (`ingest.completed`, `ingest.failed`, `grade.completed`) "Used for" column mein hain, aur routing key `user.<id>` alag likhi hai. Iska matlab shayad ye hai ki event ka **type message ke payload ke andar** jaayega, aur routing key sirf user ko batayegi. (Docs seedha nahi kehte, ye inference hai.)

Ye Lesson 2 (Module 1) se judta hai: **broker payload ko nahi padhta.** Routing key broker ke liye label hai, `type` consumer ke liye. Repo mein shape pehle se hai: [`wsEnvelopeSchema`](../../../contracts/src/ws.ts#L4) = `{ type, payload, request_id }`. Aur fixture mein `type: "ingest.completed"` ([fixtures/index.ts:208](../../../contracts/src/fixtures/index.ts#L208)). Ye WebSocket par hai, RabbitMQ par nahi, par soch wahi hai.

## G. Common Mistakes

1. **Routing key aur binding key ko do alag cheezein samajhna.** Ek hi field hai, do roles mein: message par aur binding par.
2. **Fanout par binding key se filter ki ummeed.** Fanout use ignore karta hai (docs verified).
3. **Typo.** Direct exchange exact match karta hai. Producer ya binding mein ek character ka fark aur message chupchap drop.
4. **Do alag services ko galti se ek hi queue par bind karna.** Wo compete karengi (Lesson 3). Pub/sub ke liye har service ki alag queue, **dono apni queue ko same key se bind karein**, to dono ko copy milti hai.
5. **Direct exchange par ek key kai queues ko = fanout jaisa behaviour** (docs verified). Galti se same key do queues par lagi to do jagah message jaayega.
6. **Routing key ko payload ka `type` ka substitute samajhna.** Broker payload nahi padhta. Consumer ko type chahiye to payload mein bhi rakho.
7. **Binding banana bhool jaana.** Exchange aur queue declare kar di, bind nahi ki: message unroutable, drop.

## H. Knowledge Check

1. Routing key aur binding key mein kya fark hai? Kaun set karta hai, kab? Direct exchange kya compare karta hai?
2. `jobs` (direct) exchange par ye bindings hain: queue `items` → `items.generate`; queue `grading` → `grade.short_answer`; queue `audit` → dono keys. (a) `items.generate` publish hua: kin queues ko copy milegi? (b) `items.generated` (typo) publish hua: kya hoga?
3. **Scenario:** Email aur Analytics services ne apni-apni **alag queues** banayin aur dono ko direct exchange `orders` se key `order.placed` par bind kiya. `order.placed` publish hua. Kya hoga? Aur agar dono ne **ek hi queue** (same naam) use ki hoti, to?
4. **Project:** `events` exchange par routing key `user.<id>` hai aur `realtime` ko saare users ke events chahiye. Direct exchange mein binding kaise hogi, aur dikkat kya hai? Ek possible raasta batao (andaza chalega).

---

**Same topic ka doosra take (existing notes):** [`../rabbitmq/06-exchanges-routing.md`](../rabbitmq/06-exchanges-routing.md)
