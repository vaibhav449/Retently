# 11: Cheat sheet

Sab kuch ek jagah. Tutorial padh liya ho to ye page bookmark kar lo.

---

## Shabdkosh

| Shabd                | Matlab                                                           |
| -------------------- | ---------------------------------------------------------------- |
| Producer / publisher | Message bhejne wala                                              |
| Consumer             | Message lene wala                                                |
| Broker               | RabbitMQ server                                                  |
| Exchange             | Sorting room. Message pehle yahan aata hai                       |
| Queue                | Line jisme messages intezaar karte hain                          |
| Binding              | Exchange → queue ka niyam                                        |
| Routing key          | Message ka label, jaise `grade.short_answer`                     |
| Connection           | App ↔ RabbitMQ ka TCP connection (mehnga)                        |
| Channel              | Connection ke andar ki lane (sasta)                              |
| Ack                  | "Kaam ho gaya, message hata do"                                  |
| Prefetch             | Ek consumer ke paas max kitne bina-ack messages                  |
| Durable              | Queue restart ke baad bhi bache                                  |
| Persistent           | Message disk pe likha jaaye                                      |
| Quorum queue         | Replicated queue, delivery limit ke saath. Zaroori jobs ke liye  |
| Exclusive queue      | Sirf ek connection ki temporary queue, connection band to khatam |
| DLX                  | Dead letter exchange: nikaale gaye messages yahan jaate hain     |
| TTL                  | Time to live: message kitni der zinda rahe                       |
| Publisher confirm    | RabbitMQ ka "message mil gaya" jawab                             |
| Idempotent           | Dobara karne se result nahi badalta                              |
| Parking lot          | Baar-baar fail hone wale messages ki queue, insaan dekhega       |

---

## amqplib API (jo is tutorial mein use hua)

| Code                                                        | Kaam                                             | Chapter |
| ----------------------------------------------------------- | ------------------------------------------------ | ------- |
| `await connect(url)`                                        | Connection                                       | 03      |
| `await connect(url, { recovery: { setup } })`               | Connection + apne aap reconnect                  | 09      |
| `await connection.createChannel()`                          | Normal channel                                   | 03      |
| `await connection.createConfirmChannel()`                   | Confirm wala channel                             | 05      |
| `await ch.assertQueue(name, opts)`                          | Queue banao / check karo                         | 03      |
| `await ch.assertQueue("", { exclusive: true })`             | Temporary queue, naam broker dega                | 05, 06  |
| `await ch.assertExchange(name, "topic", { durable: true })` | Exchange banao                                   | 06      |
| `await ch.bindQueue(queue, exchange, pattern)`              | Binding                                          | 06      |
| `ch.sendToQueue(queue, buf, opts)`                          | Default exchange se seedha queue mein            | 03      |
| `ch.publish(exchange, key, buf, opts)`                      | Exchange pe publish                              | 06      |
| `await ch.waitForConfirms()`                                | Saare confirms ka intezaar                       | 05      |
| `await ch.prefetch(n)`                                      | Fair dispatch / concurrency limit                | 04      |
| `await ch.consume(queue, fn, { noAck })`                    | Messages lena shuru                              | 03      |
| `ch.ack(msg)`                                               | Ho gaya                                          | 03      |
| `ch.reject(msg, requeue)`                                   | **Fail** hua (failure gina jaata hai)            | 07      |
| `ch.nack(msg, allUpTo, requeue)`                            | Process **nahi** kiya (4.3 mein gina nahi jaata) | 07      |
| `await ch.get(queue, { noAck })`                            | Ek message kheencho (scripts/debug)              | 05      |
| `await ch.cancel(consumerTag)`                              | Consumer band (graceful shutdown)                | 09      |
| `await ch.checkQueue(q)` / `purgeQueue` / `deleteQueue`     | Queue ki ginti / khaali / delete                 | 07      |

**Publish options:** `persistent`, `contentType`, `messageId`, `timestamp`, `headers`, `mandatory`.

**Events:** connection pe `error`, `close`, `blocked`, `unblocked` (recovery mein `connect`, `disconnect`, `reconnect-scheduled`). Channel pe `error`, `return`, `drain`.

---

## Queue arguments

| Argument                    | Kaam                                                            | Example                |
| --------------------------- | --------------------------------------------------------------- | ---------------------- |
| `x-queue-type`              | `classic` (default) ya `quorum`                                 | `"quorum"`             |
| `x-delivery-limit`          | Quorum: itni failed deliveries ke baad dead-letter (default 20) | `3`                    |
| `x-dead-letter-exchange`    | Nikaale gaye messages kahan jaayein                             | `"jobs.retry"` ya `""` |
| `x-dead-letter-routing-key` | Dead-letter pe routing key badlo                                | `"jobs.parked"`        |
| `x-message-ttl`             | Message kitne ms zinda rahe                                     | `10000`                |
| `x-max-length`              | Queue ki max length                                             | `100000`               |
| `x-single-active-consumer`  | Ek waqt pe sirf ek consumer (strict order)                      | `true`                 |

## Message headers jo RabbitMQ khud lagata hai

| Header                 | Kab                                                |
| ---------------------- | -------------------------------------------------- |
| `x-delivery-count`     | Quorum queue: ab tak ki failed deliveries          |
| `x-acquired-count`     | Quorum queue: kitni baar consumer ko diya (4.3 se) |
| `x-death`              | Dead-letter history: queue, reason, count, time    |
| `x-first-death-reason` | Pehli baar dead-letter kyun hua                    |
| `x-first-death-queue`  | Pehli baar kis queue se                            |

Dead-letter reasons: `rejected`, `expired`, `maxlen`, `delivery_limit`.

---

## Errors aur unka matlab

| Error                                                  | Matlab                                                      | Kya karo                                                    |
| ------------------------------------------------------ | ----------------------------------------------------------- | ----------------------------------------------------------- |
| `ECONNREFUSED`                                         | RabbitMQ chal hi nahi raha, ya galat host/port              | `pnpm infra:up`, URL check                                  |
| `403 ACCESS_REFUSED`                                   | Galat user/password, ya vhost ki permission nahi            | `.env` ka URL check                                         |
| `404 NOT_FOUND`                                        | Jo exchange/queue use kiya woh hai hi nahi (channel band)   | Startup pe topology `assert` karo                           |
| `406 PRECONDITION_FAILED`                              | Queue/exchange pehle se hai, **alag settings** ke saath     | Settings ek jagah rakho; badalni hain to nayi queue (ch 09) |
| `541 INTERNAL_ERROR ... transient_nonexcl_queues`      | `durable: false` non-exclusive queue (RabbitMQ 4 mein mana) | `durable: true` ya `exclusive: true` (ch 05)                |
| `320 CONNECTION_FORCED ... shutdown`                   | RabbitMQ band/restart hua                                   | Reconnect: crash-only ya recovery (ch 09)                   |
| `Channel closed`                                       | Pehle koi channel error hua tha, ab ye channel mar chuka    | Naya channel banao, asli error dhoondho                     |
| Log mein "dead letter cycle without reason 'rejected'" | Message dead-letter chakkar mein phenk diya gaya            | Main queue ka DLX parking lot pe rakho (ch 07)              |

---

## Terminal commands

```bash
alias rmq="docker exec study-workspace-dev-rabbitmq-1 rabbitmqctl"

rmq list_queues name messages messages_ready messages_unacknowledged consumers
rmq list_exchanges name type
rmq list_bindings source_name destination_name routing_key
rmq list_connections name state
rmq purge_queue <naam>
rmq delete_queue <naam>

docker logs -f study-workspace-dev-rabbitmq-1          # broker ke logs (warnings yahan)
docker restart study-workspace-dev-rabbitmq-1          # restart experiments ke liye
```

---

## Kya chunein?

| Sawaal                                      | Jawab                                                       |
| ------------------------------------------- | ----------------------------------------------------------- |
| Job ki queue                                | Quorum, durable, DLX → parking lot                          |
| Temporary per-process queue (notifications) | `exclusive: true`, naam `""`                                |
| Ek message, ek worker                       | Work queue (competing consumers)                            |
| Ek message, sabko copy                      | Fanout (ya topic `#`)                                       |
| Type ke hisaab se alag queues               | Topic exchange                                              |
| Fail hone pe retry                          | Nayi copy waiting room mein (TTL + DLX), `x-attempt` header |
| Baar-baar fail                              | Parking lot + alert                                         |
| Duplicate se bachna                         | Idempotency key + DB unique/lock (ch 08)                    |
| Prefetch                                    | Bhaari kaam 1–5, halka 10–50                                |
| Reconnect                                   | Worker: crash-only theek. web/realtime: recovery            |

---

## Aage padhne ke liye

- RabbitMQ ke official tutorials: https://www.rabbitmq.com/tutorials
- Quorum queues (delivery limit, poison messages): https://www.rabbitmq.com/docs/quorum-queues
- Dead letter exchanges: https://www.rabbitmq.com/docs/dlx
- `nack` vs `reject` (RabbitMQ 4.3): https://www.rabbitmq.com/docs/nack
- amqplib docs: https://amqp-node.github.io/amqplib/

Purane articles padhte waqt yaad rakhna: `durable: false`, "nack aur reject ek jaise hain", aur "quorum queues ki koi limit nahi". Ye teeno baatein RabbitMQ 4 pe ab sach nahi hain.
