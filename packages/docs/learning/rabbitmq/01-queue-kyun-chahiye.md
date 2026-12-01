# 01: Queue kyun chahiye?

Tool samajhne se pehle **problem** samjho. RabbitMQ ek jawab hai. Pehle sawaal dekhte hain.

---

## Ek kahani: student ne 100 page ki PDF upload ki

Bina queue ke, sab kuch ek hi HTTP request ke andar:

```
Browser ──── upload (100-page PDF) ────▶ web server
                                           ├─ text nikaalo            ~5 sec
                                           ├─ 300 chunks banao        ~2 sec
                                           ├─ 300 embeddings          ~1 min
                                           └─ 300 × LLM se questions  ~10 min !!
Browser ◀────────── response ───────────── 10 minute baad... agar zinda raha to
```

Kya-kya galat ho sakta hai?

1. **User 10 minute spinner dekhta rahe.** Koi nahi rukega.
2. **Timeout:** browser aur proxies itni der request khuli nahi rakhte. Request kat gayi, lekin server shayad abhi bhi kaam kar raha hai. Ab kisi ko pata nahi ki kaam hua ya nahi.
3. **Crash:** minute 7 pe server restart hua (deploy, bug, memory). 7 minute ka kaam gaya, aur **koi record nahi** ki kya bacha tha.
4. **Rush:** exam se pehle 50 students ek saath upload karein. Server pe 50 bhaari kaam ek saath, sab slow, phir sab crash.
5. **LLM ka down hona:** LLM provider 2 minute ke liye down hua, to us waqt ki har request fail. Dobara koshish kaun karega?

Revision engine mein bhi yahi baat hai. Short-answer grading LLM se hoti hai, jo kabhi 1 second leta hai, kabhi 20 second, kabhi fail. MCQ ki tarah turant nahi hota.

---

## Restaurant se seekho

Ek achha restaurant ye problem roz solve karta hai:

```
 Customers          Waiter                Ticket rail              Chef(s)
  (users)        (web server)               (QUEUE)              (worker)

  order ──▶   order likha, rail pe   ──▶  [T1] [T2] [T3] [T4]  ──▶  ek-ek ticket
              lagaya, TURANT agle                                 uthata hai,
              customer ke paas                                    apni speed se
```

- **Waiter wait nahi karta** ki dish bane. Ticket lagaya aur aage badh gaya. (Web server user ko turant "processing" bol deta hai.)
- **Chef apni speed se** kaam karta hai. Rush hua to tickets line mein lag jaate hain, koi order khota nahi.
- **Zyada chef = zyada speed.** Waiter ko kuch badalna nahi padta.
- **Chef ka haath jala** aur dish beech mein chhoot gayi? Ticket rail pe wapas jaata hai, koi aur chef bana dega. Ticket tab phatta hai jab dish **sach mein** ban jaaye.

Ab wahi PDF, queue ke saath:

```
Browser ──upload──▶ web: PDF save kiya, ek "job" queue mein daala ──▶ 202 "processing..."  (0.2 sec)
                                          │
                                          ▼
                                   [ queue: ingest ]
                                          │
                                          ▼
                                worker: parse → chunk → embed → LLM   (apni speed se)
                                          │
Browser ◀──── "PDF ready!" notification ──┘  (realtime /events se, chapter 10)
```

---

## Queue tumhe 5 cheezein deta hai

| Property              | Matlab                                                           | Restaurant mein                      | Humare project mein                                                                               |
| --------------------- | ---------------------------------------------------------------- | ------------------------------------ | ------------------------------------------------------------------------------------------------- |
| **Decoupling (time)** | Bhejne wala aur kaam karne wala ek saath zinda hon, zaroori nahi | Waiter ghar gaya, ticket rail pe hai | Worker band tha, web ne job daal diya, worker ne baad mein utha liya                              |
| **Buffering**         | Achanak aaye rush ko line mein laga do                           | Shaam ki bheed                       | 50 uploads queue mein, worker ek-ek karke                                                         |
| **Reliability**       | Message tab tak bacha rahe jab tak kaam pakka na ho jaaye        | Ticket dish banne tak nahi phatta    | Worker crash → job wapas queue mein ([chapter 04](04-work-queues-ack-prefetch.md) mein asli test) |
| **Scaling**           | Zyada workers = zyada speed, bina bhejne wale ka code badle      | Ek aur chef rakh lo                  | Ek aur worker container chala do                                                                  |
| **Retries**           | Fail hua to thodi der baad dobara koshish                        | Gas khatam, 5 min baad try           | LLM down → 2 sec baad retry ([chapter 07](07-failures-retry-dlq.md))                              |

---

## Message broker kya hota hai?

Woh software jo queues sambhaalta hai, use **message broker** kehte hain. RabbitMQ ek message broker hai.

**Daak-ghar (post office) socho:** tum chitthi daak-ghar ko dete ho. Daak-ghar use sahi pate pe pahunchata hai. Bhejne wala aur paane wala **ek dusre ko jaante tak nahi**, dono sirf daak-ghar ko jaante hain. Isliye:

- web app ko nahi pata ki kitne workers hain, kahan hain, chal rahe hain ya nahi
- worker ko nahi pata ki job kisne bheja

Dono sirf RabbitMQ se baat karte hain. Yahi **decoupling** hai.

---

## Kab queue **nahi** lagani chahiye

Queue koi jaadu nahi hai. Har queue ek extra cheez hai jise chalana, monitor karna aur debug karna padta hai.

| Situation                                      | Queue?   | Kyun                        |
| ---------------------------------------------- | -------- | --------------------------- |
| Kaam slow hai (LLM, PDF, emails)               | **Haan** | User ko rok ke rakhna galat |
| Kaam unreliable hai (bahari API fail hoti hai) | **Haan** | Retry ki zaroorat           |
| Kaam achanak bheed mein aata hai               | **Haan** | Buffering                   |
| User ko **turant** jawab chahiye               | Nahi     | Queue latency jodti hai     |
| Kaam chhota aur tez hai (milliseconds)         | Nahi     | Overhead zyada, fayda kam   |

Humare build plan ka niyam: **queue realtime path mein kabhi nahi.** Collaborative editing (Yjs), ghost text aur duel ke turns seedha WebSocket pe chalte hain. Revision engine mein bhi MCQ aur cloze ka grading seedha HTTP + Postgres hai. Sirf **short answer** (jo LLM pe wait karta hai) queue se jaata hai (`packages/docs/revision-engine/02-architecture.md`).

---

## Humare project mein RabbitMQ kahan aayega

| Phase | Kaam                         | Kaun bhejta hai                     | Kaun karta hai     |
| ----- | ---------------------------- | ----------------------------------- | ------------------ |
| 2     | PDF/notes ingestion          | web (upload), realtime (note badla) | worker             |
| 2     | Questions generate karna     | worker                              | worker             |
| 3     | Short-answer grading         | web (`/api/review/answer`)          | worker             |
| 2–3   | "Kaam ho gaya" notifications | worker                              | realtime → browser |

---

## Khud socho

Inme se kis kaam ke liye queue sahi hai? Pehle khud socho, phir jawab kholo.

1. 1000 students ko roz subah "aaj 12 reviews due hain" email bhejna
2. MCQ ka answer sahi hai ya galat, check karna
3. Duel mein opponent ko turant dikhana ki tumne answer de diya
4. Naya note save hone pe uske questions generate karna
5. Student ne apna poora data export (PDF) maanga

<details>
<summary>Jawab</summary>

1. **Haan:** 1000 emails, email provider kabhi fail bhi hota hai. Ek job bhejo, worker dheere-dheere bheje aur fail hone pe retry kare.
2. **Nahi:** ek simple comparison hai, milliseconds ka kaam. Seedha HTTP.
3. **Nahi:** realtime path hai. Queue latency jodegi. Seedha WebSocket.
4. **Haan:** LLM calls, slow aur unreliable. Ye Phase 2 ka ingestion hi hai.
5. **Haan:** bhaari kaam. User ko "ready hone pe notify karenge" bolo.

</details>

Agla chapter: [02: Mental model](02-mental-model.md), yaani RabbitMQ ke andar ke pieces.
