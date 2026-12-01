# RabbitMQ Mentor Notes (Hinglish)

Yeh tumhare personal learning notes hain (Hinglish). Pehle yeh local `docs/` mein the; ab `packages/docs/learning/` mein hain, to Git mein bhi hain.

**Kaise chalta hai:** chat mein `next` ya `confident` likho, to agla lesson yahan ek nayi `.md` file ban jaati hai. Chat mein sirf chhota summary aur pointer aata hai, poori explanation (diagrams ke saath) file mein hoti hai.

> **Mermaid diagrams VS Code mein nahi dikh rahe?** Extension "Markdown Preview Mermaid Support" install karo, phir `Ctrl+Shift+V` se preview kholo. GitHub par yeh diagrams seedha render hote hain.

---

## Progress Tracker

| Module                    | Status                                                       |
| ------------------------- | ------------------------------------------------------------ |
| 1. Foundations            | ✅ 5 lessons taught; assessment open (kabhi bhi de sakte ho) |
| 2. Core Architecture      | 🟡 In Progress (Lesson 3 of 4 taught)                        |
| 3. Installing and Running | ⚪ Not Started                                               |
| 4. Exchanges and Routing  | ⚪ Not Started                                               |
| 5. Reliability            | ⚪ Not Started                                               |
| 6. Retry and DLQ          | ⚪ Not Started                                               |
| 7. Scaling                | ⚪ Not Started                                               |
| 8. Production Concepts    | ⚪ Not Started                                               |
| 9. Implementation         | ⚪ Not Started                                               |
| 10. Project Application   | ⚪ Not Started                                               |

## Lessons

| #     | Lesson                                            | File                                                                                       | Status                                                                            |
| ----- | ------------------------------------------------- | ------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------- |
| M1-L1 | Why do we need message queues?                    | [m1-01-why-message-queues.md](m1-01-why-message-queues.md)                                 | ✅ `confident` (quiz ke answers nahi diye, Q4 Lesson 2 mein carry-over hai)       |
| M1-L2 | Message, Queue aur Broker                         | [m1-02-message-queue-broker.md](m1-02-message-queue-broker.md)                             | ✅ Aage badh gaye (quiz ke answers nahi diye, Q3 Lesson 3 mein carry-over hai)    |
| M1-L3 | Producers, Consumers aur point-to-point           | [m1-03-producers-consumers-point-to-point.md](m1-03-producers-consumers-point-to-point.md) | ✅ Aage badh gaye (quiz ke answers nahi diye)                                     |
| M1-L4 | Publish-subscribe aur event-driven architecture   | [m1-04-pub-sub-and-event-driven.md](m1-04-pub-sub-and-event-driven.md)                     | ✅ Aage badh gaye (quiz ke answers nahi diye; Doubts section mein 2 sawal pooche) |
| M1-L5 | RabbitMQ kyun exist karta hai + Module 1 revision | [m1-05-why-rabbitmq-and-module-1-revision.md](m1-05-why-rabbitmq-and-module-1-revision.md) | ✅ Aage badh gaye (Module 1 assessment open, "Open quiz items" dekho)             |
| M2-L1 | Exchange: message queue tak kaise pahunchta hai   | [m2-01-exchange.md](m2-01-exchange.md)                                                     | ✅ Aage badh gaye (quiz ke answers nahi diye)                                     |
| M2-L2 | Binding aur routing key                           | [m2-02-binding-and-routing-key.md](m2-02-binding-and-routing-key.md)                       | ✅ Aage badh gaye (quiz ke answers nahi diye)                                     |
| M2-L3 | Connection, channel aur virtual host              | [m2-03-connection-channel-vhost.md](m2-03-connection-channel-vhost.md)                     | 🟡 Taught, quiz ke answers pending                                                |
| M2-L4 | Message ka poora lifecycle + Module 2 revision    |                                                                                            | ⚪                                                                                |

## Concepts jahan struggle hua

Abhi koi record nahi. Par ye galat tasalli hai: Lesson 1 aur 2 ke quiz ke answers aaye hi nahi, to understanding **verify nahi hui**, struggle ka pata hi nahi chalta.

## Open quiz items

| Lesson | Sawal                                                                                                                                   | Kahan carry hua                                                                                                           |
| ------ | --------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| L1-L5  | Module 1 assessment, 10 sawal. L1-L4 ke saare purane sawal isme merge kar diye hain.                                                    | [m1-05-why-rabbitmq-and-module-1-revision.md](m1-05-why-rabbitmq-and-module-1-revision.md#h-module-1-assessment), Pending |
| M2-L1  | Exchange kya karta/nahi karta, default exchange, unroutable message scenario, `jobs` ek queue ya teen                                   | Lesson file ke section H mein, Pending                                                                                    |
| M2-L2  | Routing key vs binding key, direct exchange table (typo case), same key do queues, `user.<id>` ki binding                               | Lesson file ke section H mein, Pending                                                                                    |
| M2-L3  | Connection vs channel, 406 se kya marta hai (channel ya connection), vhost kya deta/nahi deta, Next.js hot reload + RabbitMQ connection | Lesson file ke section H mein, Pending                                                                                    |

## Commands

| Command              | Matlab                               |
| -------------------- | ------------------------------------ |
| `next` / `confident` | Agla lesson (nayi md file)           |
| `revise`             | Current concept dobara               |
| `example`            | Ek aur practical example             |
| `deeper`             | Zyada technical depth                |
| `project mapping`    | Is concept ko apni repo par map karo |

## Related notes

[`../rabbitmq/`](../rabbitmq/README.md) mein pehle se ek hands-on tutorial series hai (playground, code, cheat sheet). Yeh `explanation/` series concept-first mentor style mein hai. Overlap wale lessons ke end mein us series ki matching file ka link diya hai.
