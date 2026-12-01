# recordReview: ek jawab, ek transaction

Ye doc Phase 1 ke sabse zaroori tukde ke liye hai: **`recordReview()`**, `packages/revision` mein. Yahi ek function hai jo student ke jawab ko record karta hai. Spec ka principle **P2 "one write path"** kehta hai ki `review_log` aur `card_state` ko iske siwa koi aur nahi likhega.

Jahan output dikhaya hai, woh **asli output** hai: dev Postgres (pgvector pg18) pe ek alag throwaway database mein chala ke.

| Spec                                                     | Kya batata hai                                                    |
| -------------------------------------------------------- | ----------------------------------------------------------------- |
| `packages/docs/revision-engine/05-review-pipeline.md` §7 | Signature, algorithm, guarantees (atomic, idempotent, serialised) |
| §2.2                                                     | Presentation token                                                |
| `03-data-model.md` §2, §3                                | `review_log`, `card_state`, state ke Zod schemas                  |
| `10-implementation-plan.md` Phase 1                      | Tasks aur "done when"                                             |

---

## 0. Ek nazar mein

```
 browser ── POST /api/review/answer { presentation_token, confidence, response, client_latency_ms }
                     │  (route: Phase 1 ka agla kadam, abhi nahi)
                     ▼
 verifyPresentationToken()  → rid, user, item, t0          (forged / expired → 400)
                     │
                     ▼
 recordReview(input, deps)                                   ← AAJ
   1. item load karo: hai? user ka hai? retired toh nahi?   (404 / 403 / 410)
   2. gradeLocally(): option_id === answer_option_id?       (anjaan option → 422)
   3. ── TRANSACTION shuru ─────────────────────────────────
   4.   advisory lock (user, item)          ← ek waqt mein ek hi jawab
   5.   rid pehle se log mein?  → wahi jawab lautao (idempotent replay)
   6.   30 sec mein isi item ka koi aur solo jawab? → 409
   7.   card_state padho (ya scheduler.initial())
   8.   mapGrade() → grade;  scheduler.next() → nayi state
   9.   review_log INSERT  +  card_state UPSERT
  10. ── COMMIT (dono likhe gaye, ya koi bhi nahi) ──────────
```

---

## 1. Jawab record karna mushkil kyun hai?

Lagta hai bas ek row likhni hai. Par chaar tarah se cheezein bigad sakti hain:

| Khatra                                     | Kya hoga                                          | Bachav                      |
| ------------------------------------------ | ------------------------------------------------- | --------------------------- |
| **Adhoora likhna**: log likha, state nahi  | `card_state` aur `review_log` ka mel toot jaayega | **Transaction** (§2)        |
| **Do jawab ek saath** (same card)          | Ek jawab chupchaap gum ("lost update")            | **Advisory lock** (§3)      |
| **Double click** (same presentation)       | Ek jawab do baar gina jaayega                     | **Idempotency**: `rid` (§4) |
| **Do tabs** (alag presentation, same card) | Ek hi question do baar ginega                     | **30 sec ka guard** (§5)    |

Iske alawa teen jaanch aur hoti hain: item maujood hai, user use dekh sakta hai, aur wo retired nahi hai.

---

## 2. Transaction: ya toh sab, ya kuch nahi

**Analogy: bank transfer.** A ke khaate se 100 nikle aur B mein jude. Agar beech mein bijli chali gayi aur sirf nikalna hua, toh paisa gayab ho gaya. Bank dono kaam **ek transaction** mein karta hai: ya dono hon, ya koi nahi.

Hamare yahan bhi `review_log` (passbook) aur `card_state` (balance) dono ek saath likhe jaate hain. Agar `review_log` ka insert fail hua (jaise CHECK constraint toota), toh `card_state` ka update bhi **rollback** ho jaata hai. Ise ek test saabit karega.

---

## 3. Lost update aur advisory lock

`recordReview` ka kaam **padho, phir hisaab lagao, phir likho** wala hai: `card_state` padho, app ke andar `scheduler.next()` chalao, phir nayi state likho. Do jawab ek saath aaye toh kya hoga? Asli Postgres pe do sessions ne ek hi card ko ek saath "padho → 1 sec ruko → +1 likho" kiya:

```
===== nolock: two answers to the same card, 0.2 s apart =====
A read reps=0 at 31.388
B read reps=0 at 31.692
A wrote reps=1 at 32.394
B wrote reps=1 at 32.696
final reps = 1   (2 answers, so it should be 2)
===== lock: two answers to the same card, 0.2 s apart =====
A read reps=0 at 35.088
A wrote reps=1 at 36.093
B read reps=1 at 36.135
B wrote reps=2 at 37.141
final reps = 2   (2 answers, so it should be 2)
```

Bina lock ke, B ne A ka kaam **mita diya**, aur koi error bhi nahi aaya. Lock ke saath B tab tak ruka raha jab tak A ne commit nahi kiya (36.093 → 36.135), phir usne `1` padha.

**Advisory lock hi kyun, row lock (`SELECT … FOR UPDATE`) kyun nahi?** Kyunki **pehle review pe `card_state` ki row hoti hi nahi**, aur jo row hai hi nahi use lock nahi kar sakte. Advisory lock ek **naam** pe lagta hai (`hashtext('user_42:item_7')`), chahe row ho ya na ho. `pg_advisory_xact_lock` transaction khatam hote hi (commit ya rollback) khud chhoot jaata hai, toh bhoolne ka darr nahi.

Lock sirf **usi (user, item)** pe hai. Doosre cards ya doosre users ke jawab bilkul nahi rukte.

---

## 4. Idempotency: double click

Student ne "Submit" do baar dabaya (ya network ne request dobara bhej di). Dono requests me **same `presentation_token`** hai, toh same `rid` hai.

- `rid` hi `review_log.id` hai (primary key). Task 3 me humne iska default hata diya tha, isliye id token se hi aati hai.
- Transaction ke andar, lock ke baad: "kya ye `rid` pehle se log mein hai?" Haan → **naya kuch mat likho**, pehle wala nateeja lautao (`idempotentReplay: true`).
- Lock ki wajah se do parallel double-clicks bhi ek-ek karke hi chalte hain, toh dono "pehli baar" nahi maan sakte.

---

## 5. Duplicate guard: do tabs

Do tabs mein **alag-alag presentations** hain, toh `rid` bhi alag hain, aur idempotency nahi bachayegi. Isliye spec ka rule hai: isi user ka isi item pe **30 second ke andar** koi aur solo jawab aa chuka hai, toh **409**. Duel isse bahar hai.

---

## 6. Presentation token (agle kadam ke liye)

Wahi idea jo realtime token mein tha (realtime-token doc §4): ek **signed JWT**, `jose` se, HS256.

| Claim | Matlab                                                                       |
| ----- | ---------------------------------------------------------------------------- |
| `jti` | `rid`, jo `review_log.id` banega                                             |
| `sub` | user                                                                         |
| `iid` | item                                                                         |
| `sid` | session (Phase 3 tak `null`)                                                 |
| `t0`  | dikhane ka waqt (ms). Server isse latency check karta hai                    |
| `exp` | `t0 + 6 ghante`                                                              |
| `aud` | `retently-review`, taaki realtime ka token yahan na chal sake (aur ulta bhi) |

Payload **padha ja sakta hai** (base64), aur usme koi raaz nahi hai, jawab toh bilkul nahi. Secret `REVIEW_TOKEN_SECRET` hoga, jo web ke env mein agle kadam (API route) pe aayega.

---

## 7. UUID v7: time ke hisaab se sort hone wali ids

`rid` ek **UUID v7** hai: pehle 48 bits **milliseconds ka timestamp**, phir version `7`, phir random bits. Is wajah se **jo pehle bana, wo sort mein bhi pehle aata hai**. Replay ke liye log ko `(reviewed_at, id)` se order karna hota hai. Agar do reviews ka time ek jaisa ho, toh v7 id bhi sahi kram batati hai. Node mein v7 ka built-in function nahi hai, toh ek chhota sa helper likhenge, jisme random bytes bahar se aayenge taaki test ho sake.

---

## 8. Phase 1 mein jaan-boojh ke kya simple hai

| Cheez                      | Phase 1                                                        | Baad mein                             |
| -------------------------- | -------------------------------------------------------------- | ------------------------------------- |
| Latency median (fast/slow) | `medianMs = null`, toh Sure + sahi = **Good**, Easy kabhi nahi | Phase 3 (rolling median)              |
| `misconception_until`      | `null` (flag nateeje mein aata hai)                            | Phase 3 (agle local din ki subah)     |
| Grading                    | Sirf **MCQ** (option id)                                       | Cloze Phase 3, short answer worker se |
| Access                     | Sirf **owner** (item → chunk → source → owner)                 | Phase 2: sharing, `canAccessSource()` |
| Scheduler                  | `placeholder-v0` (registry ka `active`)                        | Phase 2: FSRS                         |

---

## 9. Kya-kya banega (pieces)

| #   | Piece                                                | Kahan                                            |
| --- | ---------------------------------------------------- | ------------------------------------------------ |
| 1   | `cardStateSchema` (Zod): DB se padhi state ki jaanch | `packages/scheduler/src/schema.ts`               |
| 2   | `ReviewError` (code → HTTP status)                   | `packages/revision/src/errors.ts`                |
| 3   | `gradeLocally()`                                     | `packages/revision/src/grading/gradeResponse.ts` |
| 4   | `uuidv7()` + presentation token                      | `packages/revision/src/record/{uuidv7,token}.ts` |
| 5   | `recordReview()`                                     | `packages/revision/src/record/recordReview.ts`   |
| 6   | Integration tests: har run ka apna throwaway DB      | `*.int.test.ts`, `npm run test:integration`      |
| 7   | CI: Postgres ke saath naya job                       | `.github/workflows/ci.yml`                       |

---

## 10. Aaj kya NAHI

`/api/review/next` aur `answer` routes, review screen, latency median, misconception override, FSRS, aur `canAccessSource()` (packages/db).

---

## 10.5 Bana, aur saboot (asli output)

**Integration tests** asli Postgres pe chale. Har run ek throwaway database banata hai aur baad mein use drop kar deta hai (`npm run test:integration`):

```
✓ records a first review as one review_log row and one card_state row
✓ advances the card next day: a confident wrong answer is Again and a misconception
✓ records a double submit of the same presentation once and replays the first result
✓ writes one row when the same presentation is submitted twice at the same moment
✓ serialises parallel answers to one card, so no update is lost
✓ refuses a second solo answer from another tab within 30 seconds, and accepts one after
✓ refuses a review id that already belongs to another item
✓ refuses items that don't exist, belong to someone else, or were retired
✓ refuses an option that is not on the item, and writes nothing
✓ writes nothing when the review_log insert fails
✓ rolls the review_log row back when writing card_state fails after it
✓ keeps advancing a card with the scheduler that wrote it, not the active one
Tests  12 passed (12)
```

**Mutation checks.** Har bachav jaan-boojh ke hataya, aur test ne use pakda:

| Hataya                | Kya hua                                                                                                                       |
| --------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| Advisory lock         | `expected { reps: 2 } to match { reps: 5 }`. 5 parallel jawab mein se 3 **gum** ho gaye (§3 wala lost update, asli code mein) |
| Idempotency (`prior`) | 3 tests fail: double submit, ek saath submit, aur id conflict                                                                 |
| 30 sec guard          | `expected 'no error' to be 'duplicate_answer'`                                                                                |

Restore karne ke baad 12/12 phir se pass.

**Raste mein mili baatein:**

- Pehle review pe row lock kaam nahi karta, kyunki row hi nahi hoti. Advisory lock ek naam pe lagta hai.
- Atomicity ka sachcha test tab hota hai jab failure **pehle likhne ke baad** aaye. Isliye ek "broken" scheduler banaya jo `due_at` null lautata hai: log insert ho chuka tha, phir bhi rollback hua.
- Unit tests (`npm run check`) ko database nahi chahiye. Integration tests alag command aur alag CI job mein chalte hain.

---

## 11. Check questions

<details>
<summary>1. Pehle review pe row lock kyun kaam nahi karta?</summary>

Kyunki `card_state` ki row abhi bani hi nahi hai, aur `SELECT … FOR UPDATE` sirf maujooda rows ko lock karta hai. Advisory lock ek naam (user:item) pe lagta hai, chahe row ho ya na ho.

</details>

<details>
<summary>2. Double click aur do tabs mein kya fark hai, aur kaun kisse bachata hai?</summary>

Double click mein **same token**, yaani same `rid` hota hai, toh idempotency pehla nateeja lauta deti hai. Do tabs mein **alag tokens**, yaani alag `rid` hote hain, toh 30 second ka duplicate guard 409 deta hai.

</details>

<details>
<summary>3. Phase 1 mein "Sure + sahi" ko Easy kyun nahi milta?</summary>

Easy ke liye jawab "fast" hona chahiye, jo student ke apne median latency se tay hota hai. Median ka hisaab Phase 3 mein aayega. Tab tak `medianMs = null` hai, aur cold-start rule kehta hai: saboot nahi, toh Easy nahi.

</details>
