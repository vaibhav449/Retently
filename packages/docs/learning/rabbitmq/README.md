# RabbitMQ: first principles se, haath se karke

Ye tutorial isliye hai ki tum project ka RabbitMQ wala hissa **khud** bana sako:

- **Phase 2:** ingestion worker (PDF → chunks → questions)
- **Phase 3:** revision engine ka short-answer grading (`grade.short_answer` → worker → `grade.completed`)

Har code example **RabbitMQ 4.3.6 + amqplib 2.2.0** pe chala ke check kiya gaya hai. Jahan output dikhaya hai, woh **asli output** hai, banaya hua nahi.

---

## Ek nazar mein poora RabbitMQ

```
  Producer ──publish──▶ Exchange ──(binding + routing key)──▶ Queue ──deliver──▶ Consumer
  (web app)            (sorting room)                         (line)            (worker)
                                                                ▲                  │
                                                                └────── ack ───────┘
                                                              "kaam ho gaya, hata do"
```

Pura tutorial isi ek diagram ko dheere-dheere kholta hai.

---

## Chapters

| #   | Chapter                                                      | Ek line mein                                                      |
| --- | ------------------------------------------------------------ | ----------------------------------------------------------------- |
| 00  | [Playground setup](00-playground-setup.md)                   | Experiment karne ki jagah banao (5 minute)                        |
| 01  | [Queue kyun chahiye?](01-queue-kyun-chahiye.md)              | Problem pehle, tool baad mein. Restaurant ki ticket rail          |
| 02  | [Mental model](02-mental-model.md)                           | Producer, exchange, queue, consumer, channel, message ki anatomy  |
| 03  | [Pehla message](03-pehla-message.md)                         | Hello world: bhejo, lo, ack karo                                  |
| 04  | [Work queues, ack, prefetch](04-work-queues-ack-prefetch.md) | Kaam baantna, crash pe kya hota hai, slow worker ki problem       |
| 05  | [Durability aur confirms](05-durability-confirms.md)         | Restart ke baad bhi message bache; "message pahuncha ya nahi?"    |
| 06  | [Exchanges aur routing](06-exchanges-routing.md)             | Direct, fanout, topic. Kaunsa message kis queue mein              |
| 07  | [Failures, retry, dead letters](07-failures-retry-dlq.md)    | Fail hone pe kya karein, retry with delay, parking lot            |
| 08  | [Idempotency aur ordering](08-idempotency-ordering.md)       | Duplicate messages aayenge hi. Unse kaise bachein                 |
| 09  | [Production ki aadatein](09-production-habits.md)            | Reconnect, graceful shutdown, message design, monitoring          |
| 10  | [Project blueprint](10-project-blueprint.md)                 | Humare project mein RabbitMQ: topology, contracts, worker ka flow |
| 11  | [Cheat sheet](11-cheatsheet.md)                              | Saare commands, errors, shabd ek jagah                            |

**Padhne ka tareeka:** order mein padho. Har chapter mein code hai. Use playground mein chalao, dashboard mein dekho, aur "Khud karke dekho" **skip mat karna**. RabbitMQ haath se chhoo ke hi samajh aata hai.

---

## Purane tutorials se saavdhaan

Internet pe zyada tar RabbitMQ tutorials purane hain (RabbitMQ 3.x, amqplib 0.10). Tumhare version mein kuch cheezein **badal chuki hain**, aur ye tutorial unhe asli test karke dikhata hai:

| Badlaav                                                                            | Chapter                         |
| ---------------------------------------------------------------------------------- | ------------------------------- |
| `durable: false` wali queue ab **mana** hai. Broker poora connection gira deta hai | [05](05-durability-confirms.md) |
| Quorum queues ki **delivery limit default 20** hai (RabbitMQ 4.0 se)               | [07](07-failures-retry-dlq.md)  |
| RabbitMQ 4.3 mein `nack` aur `reject` ka **matlab alag** ho gaya                   | [07](07-failures-retry-dlq.md)  |
| amqplib 2 mein **built-in reconnect** (recovery) aa gaya                           | [09](09-production-habits.md)   |

---

## Versions

| Cheez    | Version                                                                    |
| -------- | -------------------------------------------------------------------------- |
| RabbitMQ | 4.3.6 (`rabbitmq:4-management-alpine` image, repo ka `docker-compose.yml`) |
| amqplib  | 2.2.0 (wahi jo `apps/worker` mein hai)                                     |
| Node     | 24                                                                         |
| Language | TypeScript, `tsx` se chalate hain                                          |

Revision engine mein RabbitMQ kahan aata hai, uska spec `packages/docs/revision-engine/05-review-pipeline.md` §8.3 mein hai. [Chapter 10](10-project-blueprint.md) is tutorial ko usi se jodta hai.
