# Scheduler: "kab dobara poochna hai" ka dimaag

Ye doc Task 2 ke liye hai: **naya package `packages/scheduler`**. Isme sabse pehle problem (bhoolna) samjhenge, phir scheduler kya karta hai, wo "pure" kyun hona chahiye, uske types, `placeholder-v0`, registry, purity ki pehredari, aur aakhir mein package kaise banega.

Jahan output dikhaya hai, woh **asli output** hai, Node 24.21.0 pe chala ke. Section 5 ka worked example scratchpad ke ek chhote prototype se nikla hai jo spec ke rules follow karta hai. Asli code tum chunk 2.3 mein likhoge, aur uske tests yahi numbers check karenge.

| Spec                                                      | Kya batata hai                                           |
| --------------------------------------------------------- | -------------------------------------------------------- |
| `packages/docs/revision-engine/04-scheduler.md` §1, §2    | Scheduler ka kaam, interface, purity rules               |
| `packages/docs/revision-engine/04-scheduler.md` §8        | Versions: `placeholder-v0`, `fsrs6-v1`, `sm2-v1`         |
| `packages/docs/revision-engine/03-data-model.md` §2–§5    | `card_state` kaise store hota hai, replay (fold)         |
| `packages/docs/revision-engine/05-review-pipeline.md`     | `mapGrade` (§5) aur `recordReview` mein scheduler (§7.2) |
| `packages/docs/revision-engine/10-implementation-plan.md` | Phase 0 aur Phase 1 ke tasks                             |

**Is doc mein:**

0. Ek nazar mein
1. Problem: hum bhoolte kyun hain
2. Scheduler ka kaam: sirf do sawaal
3. "Pure" kyun? (sabse important section)
4. Types: Grade, CardState, Scheduler
5. `placeholder-v0`: jaan-boojh ke "bewakoof" scheduler
6. Time ka hisaab: ek "din" kitna hota hai
7. Registry aur versions
8. Purity ki pehredari: teen deewarein
9. Package kaise banega
10. Bonus: `mapGrade`
11. Aaj kya NAHI bana rahe
12. Docs vs code: jo faisle abhi baaki hain
13. Shabdkosh
14. Check questions

---

## 0. Ek nazar mein

```
 student answer deta hai
        │
        ▼
 mapGrade(confidence, correct)  ──▶  Grade 1..4          (packages/revision, baad mein)
        │
        ▼
 registry.get("placeholder-v0")  ──▶  scheduler           (packages/scheduler  ← AAJ)
        │
        ▼
 scheduler.next(state, grade, now)  ──▶  naya CardState { due_at, reps, lapses, … }
        │
        ▼
 recordReview(): review_log + card_state, ek transaction   (packages/revision, Phase 1)
```

- **Scheduler ek calculator hai:** purani memory state + grade + "abhi ka time" do, toh wo nayi state aur agli due date deta hai.
- Wo **pure** hai: na DB, na ghadi, na random. Same input pe hamesha same output. Isi ki wajah se replay, evaluation aur exam mode possible hain.
- Aaj sirf **dhaancha** (interface + types) aur ek **dummy scheduler** banega: `placeholder-v0`, jisme sab kuch 1 din baad due hota hai. Asli FSRS Phase 2 mein aayega, isi interface ke peeche.

---

## 1. Problem: hum bhoolte kyun hain

### 1.1 Chhed wali balti

Yaad ko ek **balti** samjho jisme neeche ek chhota sa **chhed** hai:

- Kuch naya padha, toh balti bhar gayi. Tumhe 100% yaad hai.
- Time ke saath paani nikalta rehta hai. Yaad kam hoti jaati hai.
- **Revise** kiya, toh balti dobara bhar jaati hai. Aur sahi waqt pe revise kiya, toh **chhed chhota** ho jaata hai: agli baar paani aur dheere nikalega.

Do shabd yahin se aate hain:

| Shabd                  | Balti mein             | Matlab                                                               |
| ---------------------- | ---------------------- | -------------------------------------------------------------------- |
| **R** (retrievability) | Abhi paani kitna hai   | Is waqt poocha jaaye toh sahi jawab aane ki **probability** (0 se 1) |
| **S** (stability)      | Chhed kitna chhota hai | Kitne **din** mein R girke **0.9** tak aata hai                      |

### 1.2 Spaced repetition

- **Bahut jaldi** revise kiya (balti abhi bhari thi)? Time barbaad hua, aur chhed bhi zyada chhota nahi hua.
- **Bahut der** se revise kiya (balti khaali)? Tum bhool chuke the, ab dobara seekhna padega.
- **Sahi waqt:** jab R lagbhag 0.9 tak gire, tab poocho. Isi ko **spaced repetition** kehte hain. Har achhi revision ke baad agla gap bada hota jaata hai (1 din, 3 din, 2 hafte…).

**Scheduler ka poora kaam yahi hai: har question ke liye "agli baar kab poochna hai" decide karna.**

---

## 2. Scheduler ka kaam: sirf do sawaal

Spec (`04-scheduler.md` §1) ke hisaab se scheduler **ek student ke ek question** ke baare mein sirf do sawaalon ka jawab deta hai:

| Method                      | Sawaal                                                                       |
| --------------------------- | ---------------------------------------------------------------------------- |
| `next(state, grade, now)`   | "Is review ke baad memory ki nayi state kya hai, aur agli baar kab due hai?" |
| `retrievability(state, at)` | "Agar `at` time pe poocha jaaye, toh yaad rehne ki probability kya hai?"     |

Saath mein do chhote helpers bhi hain:

| Method                 | Kyun                                                                                     |
| ---------------------- | ---------------------------------------------------------------------------------------- |
| `initial()`            | Jo question kabhi poocha hi nahi gaya, uski khaali state                                 |
| `stabilityDays(state)` | S (ya interval) din mein. Queue ranker ko chahiye, bina ye jaane ki scheduler kaunsa hai |

### Scheduler kya **nahi** jaanta

Scheduler ko confidence, galti, latency, topic, exam, budget, **kuch nahi** pata. Use sirf ek **grade (1–4)** aur ek **timestamp** milta hai:

```
 "Sure + galat"     ┐
 "Think so + sahi"  ├──▶ mapGrade (packages/revision) ──▶ Grade 1..4 ──▶ scheduler
 latency, context   ┘
```

Ye alag kyun rakha? Taaki dimaag ke do hisse alag rahein. Scheduler sirf **yaad ka maths** hai, aur product ke rules (confidence, misconception) `packages/revision` mein rehte hain. Kal FSRS ki jagah SM-2 lagao, toh product ka ek bhi rule nahi badalta.

---

## 3. "Pure" kyun? (sabse important section)

### 3.1 Pure function kya hota hai

**Pure function** = ek **calculator**. Same buttons dabao, hamesha same jawab aayega. Do sharten hain:

1. Output **sirf arguments** pe depend kare. Chupke se ghadi (`Date.now()`), random (`Math.random()`), DB ya file na padhe.
2. Bahar kuch na badle. Input object ko bhi mutate na kare, naya object lautaye.

**Impure:** "abhi ka time" khud padh liya:

```js
const impureNext = (state) => {
  const now = new Date(); // hidden clock
  return { ...state, due_at: new Date(now.getTime() + DAY_MS).toISOString() };
};
```

**Pure:** time **argument** mein aata hai:

```js
const pureNext = (state, grade, now) => ({
  ...state,
  due_at: new Date(now.getTime() + DAY_MS).toISOString(),
});
```

### 3.2 Asli experiment: ek hi log, do baar replay

Teen reviews ka ek log liya (1, 3 aur 4 October), aur use dono functions se do baar "replay" kiya, beech mein 1.2 second ka gap rakh ke:

```
impure, run 1 -> due_at 2026-10-21T13:34:51.233Z
impure, run 2 -> due_at 2026-10-21T13:34:52.443Z (DIFFERENT!)
pure,   run 1 -> due_at 2026-10-05T08:30:00.000Z
pure,   run 2 -> due_at 2026-10-05T08:30:00.000Z (same)
```

Impure version ne **October 2026 ke review** ke liye due date **aaj ki date** se nikaal di, aur har run pe alag! Pure version har baar bilkul same, aur sahi, jawab deta hai: aakhri review (4 Oct 08:30) + 1 din.

### 3.3 Replay ki zaroorat kahan hai: bank passbook

Bank mein **passbook** (har transaction ki list) aur **balance** hota hai. Balance kabhi bhi passbook ke saare transactions jod ke dobara nikaala ja sakta hai. **Passbook sach hai, balance sirf ek cache hai.**

Hamare engine mein bhi bilkul yahi hai (spec ka principle **P4**):

| Bank     | Retently                                                |
| -------- | ------------------------------------------------------- |
| Passbook | `review_log`: har answer ki row, kabhi badli nahi jaati |
| Balance  | `card_state`: abhi ki memory state                      |
| Jodna    | `fold(scheduler.next, review_log)`                      |

**`fold`** ka matlab hai: `initial()` se shuru karo, aur log ki har row pe `next()` lagate jao:

```
initial() ─next(Good, 1 Oct)─▶ s1 ─next(Again, 3 Oct)─▶ s2 ─next(Good, 4 Oct)─▶ s3 = card_state
```

Ye sirf tab kaam karta hai jab `next` **pure** ho. Iske bina chaar cheezein toot jaati hain:

| Kaam                               | Kab     | Pure kyun chahiye                                                                                    |
| ---------------------------------- | ------- | ---------------------------------------------------------------------------------------------------- |
| **Scheduler badalna**              | Phase 2 | placeholder se FSRS pe jaate waqt saare `card_state` log se dobara banenge (`rebuildCardState`)      |
| **Consistency check**              | Nightly | `card_state` aur log ka replay match karne chahiye (invariant **I2**). Mismatch = bug                |
| **Evaluation**                     | Phase 6 | Ek hi log ko FSRS aur SM-2 dono se replay karke compare karna                                        |
| **Exam mode / synthetic students** | Phase 3 | "Exam ke din R kitna hoga?" = future ka time argument mein dena. Simulated clock se students chalana |

### 3.4 Tests bhi aasaan ho jaate hain

Pure function ke test mein na DB chahiye, na ghadi rokni padti hai. Input do aur output check karo. Pura test suite milliseconds mein chalta hai.

---

## 4. Types: Grade, CardState, Scheduler

Ye spec (`04-scheduler.md` §2) ka interface hai. Chunk 2.2 mein ise `src/types.ts` mein likhoge:

```ts
export type Grade = 1 | 2 | 3 | 4; // Again | Hard | Good | Easy

/** Serialisable. Stored as card_state.state (jsonb). `kind` tells scheduler families apart. */
export interface CardState {
  kind: "fsrs" | "sm2" | "placeholder";
  last_review_at: string | null; // ISO-8601 UTC; null = never reviewed
  due_at: string | null; // ISO-8601 UTC; null = never reviewed
  reps: number; // total reviews applied
  lapses: number; // Again grades after the first review
}

export interface Scheduler {
  readonly version: string; // 'placeholder-v0' | 'fsrs6-v1' | 'sm2-v1'
  initial(): CardState;
  next(state: CardState, grade: Grade, now: Date): CardState;
  retrievability(state: CardState, at: Date): number; // 0..1; 0 if never reviewed
  stabilityDays(state: CardState): number;
}
```

### 4.1 Har cheez kyun aisi hai

| Cheez                                        | Kyun                                                                                                                                                             |
| -------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `type Grade = 1 \| 2 \| 3 \| 4`              | **Literal union**: sirf ye 4 numbers allowed. `next(state, 5, now)` likha toh TypeScript compile hi nahi karega                                                  |
| Dates **string** hain, `Date` nahi           | `CardState` DB mein **JSON (jsonb)** banke jaata hai. JSON mein `Date` object nahi hota, string hoti hai. Isliye ISO-8601 string (`"2026-10-01T09:00:00.000Z"`)  |
| `null` = kabhi review nahi hua               | "Abhi tak nahi" aur "kisi date pe" alag cheezein hain. `null` ise saaf bolta hai                                                                                 |
| `kind`                                       | State dekh ke pata chale ki **kis scheduler family ki** hai. FSRS state mein `stability` hota hai, placeholder mein nahi. Galat scheduler ko galat state na mile |
| `lapses` = pehle review ke **baad** ke Again | Pehli baar galat hona "bhoolna" nahi hai, tumne kabhi seekha hi nahi tha. Lapse tab hai jab seekhi hui cheez bhool gaye                                          |
| `readonly version`                           | Version kabhi badalna nahi chahiye, kyunki har `review_log` row mein yahi naam likha jaata hai                                                                   |
| `now: Date` argument                         | Section 3 wali purity: time **bahar se** aata hai                                                                                                                |

### 4.2 Interface kyun, class kyun nahi

`Scheduler` ek **interface** hai: "jo bhi ye 5 cheezein de, wo scheduler hai". `placeholder-v0`, `fsrs6-v1` aur `sm2-v1` teeno isi shakal ke honge. `recordReview()` sirf interface jaanta hai, isliye Phase 2 mein FSRS laga do toh `recordReview()` ka code nahi badlega. Ise **plug-in** ki tarah socho: socket wahi rehta hai, appliance badal jaata hai.

---

## 5. `placeholder-v0`: jaan-boojh ke "bewakoof" scheduler

### 5.1 Rules (spec `04-scheduler.md` §8)

> Everything due in 1 day; R = 0.9^t

Plain words mein:

| Method                      | Rule                                                                                                                                                         |
| --------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `initial()`                 | `{ kind: "placeholder", last_review_at: null, due_at: null, reps: 0, lapses: 0 }`                                                                            |
| `next(state, grade, now)`   | `last_review_at = now`, `due_at = now + 1 din` (**grade kuch bhi ho**), `reps + 1`, aur `lapses + 1` sirf jab grade = Again **aur** pehle review ho chuka ho |
| `retrievability(state, at)` | Kabhi review nahi hua → `0`. Warna `0.9 ^ t`, jahan `t` = last review se `at` tak ke din (fractional, minimum 0)                                             |
| `stabilityDays(state)`      | Spec mein nahi likha. Prastaav: kabhi review nahi hua toh `0`, warna `1` (interval hamesha 1 din). Faisla chunk 2.3 mein                                     |

### 5.2 `0.9^t` ka matlab (asli output)

```
t = 0    days -> R = 1
t = 0.5  days -> R = 0.9487
t = 1    days -> R = 0.9
t = 2    days -> R = 0.81
t = 3    days -> R = 0.729
t = 7    days -> R = 0.4783
t = 14   days -> R = 0.2288
t = 30   days -> R = 0.0424
```

`t = 1` pe `R = 0.9`. Ye FSRS ke **S** wali definition se match karta hai ("R ko 0.9 tak girne mein kitne din"). Matlab placeholder aisa hai jaise har card ki **stability hamesha 1 din** ho. Isliye `stabilityDays = 1` wala prastaav logical hai.

### 5.3 Ek card ki zindagi (prototype ka asli output)

```
initial: {"kind":"placeholder","last_review_at":null,"due_at":null,"reps":0,"lapses":0}
2026-10-01T09:00:00.000Z  Good   R before=0      -> due 2026-10-02T09:00:00.000Z  reps=1 lapses=0
2026-10-02T09:00:00.000Z  Good   R before=0.9    -> due 2026-10-03T09:00:00.000Z  reps=2 lapses=0
2026-10-05T09:00:00.000Z  Again  R before=0.729  -> due 2026-10-06T09:00:00.000Z  reps=3 lapses=1
2026-10-05T21:00:00.000Z  Easy   R before=0.9487 -> due 2026-10-06T21:00:00.000Z  reps=4 lapses=1
```

Dhyan do:

- Pehle review se pehle `R = 0`, kyunki card kabhi review hua hi nahi.
- 5 October ko student **3 din late** aaya, toh `R = 0.729`. Galat jawab diya (Again), toh `lapses` 0 se 1 ho gaya.
- Usi shaam **Easy** diya, phir bhi due **1 din** baad. Placeholder grade ko due date ke liye ignore karta hai.

### 5.4 Itna "bewakoof" scheduler banaya hi kyun?

1. **Walking skeleton (Phase 1):** pehle poora loop chalna chahiye (note → question → review → log). Asli maths baad mein aayega.
2. **Data abhi se jama hota hai (principle P1, "capture before intelligence"):** `review_log` mein **asli grade** likha jaata hai, chahe placeholder use ignore kare. Phase 2 mein FSRS aayega, toh `rebuildCardState` purana log replay karega aur har card ki sahi FSRS state ban jaayegi. **Kuch nahi khoyega.**
3. **Interface pakka ho jaata hai:** jo `recordReview()` placeholder ke saath chalta hai, wahi FSRS ke saath bhi chalega.

### 5.5 Edge cases jinke tests banenge

| Case                                               | Kya hona chahiye                                                                              |
| -------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| Kabhi review nahi hua, `retrievability`            | `0`                                                                                           |
| Pehla review hi **Again**                          | `lapses` 0 hi rahe (lapse sirf pehle review ke baad)                                          |
| Jaldi review (t = 0.5 din)                         | Allowed hai. `R ≈ 0.9487`, due phir bhi `now + 1 din`                                         |
| `at` last review se **pehle** ka hai               | `t` ko 0 maano (minimum 0), toh `R = 1`. Negative din nahi hote                               |
| Input state                                        | **Kabhi mutate nahi**, hamesha naya object                                                    |
| FSRS ki state placeholder ko di gayi (`kind` alag) | Prastaav: **error throw**. Galat scheduler chupchaap galat jawab na de. Faisla chunk 2.3 mein |

---

## 6. Time ka hisaab: ek "din" kitna hota hai

### 6.1 Ek hi definition

Spec ka rule hai ki "din" ka **ek hi** matlab ho:

```
daysBetween(later, earlier) = (later − earlier) / 86_400_000      // 1 din = 24 × 60 × 60 × 1000 ms
```

Ye ek `daysBetween()` helper mein rahega (`src/time.ts`), aur poore package mein **sirf yahi** use hoga.

### 6.2 Kyun? Ek asli jaal

Student ne raat **22:00 IST** pe review kiya, aur agli subah **06:00 IST** pe phir. Beech mein sirf 8 ghante gaye. Do tareeke se gino (asli output):

```
as UTC: 2026-10-19T16:30:00.000Z -> 2026-10-20T00:30:00.000Z
fractional days (our rule):   0.3333
UTC calendar days (ts-fsrs):  1
```

UTC calendar se ginti karo toh 8 ghante "**1 din**" ban jaate hain, kyunki beech mein UTC ki midnight (IST mein 05:30) aa gayi. `ts-fsrs` ki high-level API yahi karti hai, isliye spec usse bachke chalta hai (decision D-02). Hum **fractional din** ginte hain: 8 ghante = 0.3333 din. Ye har time zone mein sahi hai.

### 6.3 Time zones scheduler mein nahi

Scheduler poori tarah **UTC aur milliseconds** mein sochta hai. "Aaj", "kal subah", IST jaisi cheezein `packages/revision` sambhalega (Phase 3). Scheduler ko bas ek `Date` milta hai.

---

## 7. Registry aur versions

### 7.1 Version kyun

Har scheduler ka ek **naam aur version** hota hai: `placeholder-v0`, `fsrs6-v1`, `sm2-v1`. Ye naam har `review_log` row aur `card_state` row mein likha jaata hai.

Isse recipe ki tarah socho. Restaurant ne recipe badli, toh purane bills pe purani recipe ka naam rehta hai. Kal agar FSRS ke parameters badle, toh wo **naya version** (`fsrs6-v2`) hoga. Purani rows apna version yaad rakhti hain, toh audit aur replay dono saaf rehte hain.

### 7.2 Registry

**Registry** = version naam → scheduler ki ek chhoti "phone book":

```
registry.get("placeholder-v0")  → placeholder scheduler
registry.get("fsrs6-v1")        → FSRS scheduler           (Phase 2)
registry.get("kuch-aur")        → error: unknown version
registry.active                 → naye cards ke liye jo scheduler chal raha hai
```

`recordReview()` isse aise use karta hai (spec `05` §7.2):

```ts
const sched = row ? deps.registry.get(row.scheduler_version) : deps.registry.active;
const state = row?.state ?? sched.initial();
const next = sched.next(state, grade, now);
```

Ek important rule (`03-data-model.md` §5): **jo state jis version ne banayi, use wahi version aage badhata hai.** Purani state ko naya scheduler kabhi nahi chhoota. Version badalna = poora rebuild.

---

## 8. Purity ki pehredari: teen deewarein

"Pure rakhna" ek vaada hai, aur vaade toot jaate hain. Isliye spec ise **enforce** karta hai. Teen deewarein hongi:

### 8.1 Deewar 1: TypeScript

`now: Date` argument zaroori hai, aur `Grade` sirf 1–4. Galat call compile hi nahi hogi.

### 8.2 Deewar 2: ESLint (package ke `eslint.config.mjs` mein)

Built-in ESLint rules se ye cheezein `packages/scheduler` mein **mana** ho jaayengi:

| Mana                                      | Rule                                 |
| ----------------------------------------- | ------------------------------------ |
| `Date.now()`, `Math.random()`             | `no-restricted-properties`           |
| `new Date()` **bina argument**            | `no-restricted-syntax` (selector se) |
| `crypto`, `performance` globals           | `no-restricted-globals`              |
| `@repo/db`, `node:fs`, `node:net` imports | `no-restricted-imports`              |

Matlab koi galti se `Date.now()` likhe, toh `npm run check` fail ho jaayega. (`new Date(state.last_review_at)` allowed hai, kyunki wo string se date bana raha hai, ghadi nahi padh raha.)

### 8.3 Deewar 3: tests

**Immutability:** input ko `Object.freeze` karke do. ES modules strict mode mein chalte hain, toh mutate karne ki koshish error deti hai (asli output):

```
TypeError: Cannot assign to read only property 'reps' of object '#<Object>'
```

**Ghadi ka bomb:** test ke dauraan global `Date` ko ek aisi class se badal do jo **bina argument** wale `new Date()` aur `Date.now()` pe phat jaaye (asli output):

```
impureNext -> hidden clock: new Date() with no arguments
pureNext   -> ok
```

Spec `vi.useFakeTimers()` ka zikr karta hai. Par fake timers sirf ghadi ko **rok** dete hain, `Date.now()` phir bhi chal jaata hai aur test pass ho jaata hai. **Bomb** zyada pakka hai, kyunki chhupi ghadi chhui toh test seedha fail. Isi tarah `Math.random` ko bhi throw karwayenge (Vitest ke `vi.stubGlobal` aur `vi.spyOn` se).

---

## 9. Package kaise banega

### 9.1 Files

`packages/realtime-token` ka pattern copy karenge (wo bhi ek chhota, pure-ish package hai):

```
packages/scheduler/
  package.json          name "@repo/scheduler", exports "./src/index.ts", exact versions
  tsconfig.json         extends @repo/typescript-config/node.json
  eslint.config.mjs     base config + purity rules (8.2)
  src/types.ts          Grade, CardState, Scheduler            (chunk 2.2)
  src/time.ts           daysBetween(), addDays()               (chunk 2.3)
  src/placeholder.ts    placeholder-v0                         (chunk 2.3)
  src/registry.ts       version → scheduler                    (chunk 2.4)
  src/index.ts          public exports
  src/*.test.ts         behaviour + purity tests               (chunk 2.5)
```

### 9.2 `package.json` ke rules (repo ki aadat)

- **Exact versions** (`"vitest": "5.0.5"`, `^` nahi). Same lockfile, sabke laptop pe same behaviour.
- Internal packages `"*"` se (`"@repo/eslint-config": "*"`).
- `"exports": { ".": "./src/index.ts" }`: TypeScript source hi export hota hai. Build ki zaroorat nahi, kyunki jo app ise use karegi uska bundler (tsup/Next) ise compile kar lega.
- Phir repo root pe `npm install`, jo naye package ko workspace mein **link** karta hai.

### 9.3 Kaun ise use karega

Abhi koi nahi. Phase 1 mein `packages/revision` (`recordReview`) ise import karega. Isliye aaj ka "done" ye hai: **types compile hon, placeholder ke tests pass hon, aur purity ki deewarein khadi hon.**

---

## 10. Bonus: `mapGrade`

Time bacha toh: confidence × correctness → grade (spec `05` §5.1):

| Context | Confidence | Sahi? | Speed                | Grade         | Misconception                |
| ------- | ---------- | ----- | -------------------- | ------------- | ---------------------------- |
| solo    | Sure       | ✓     | fast                 | **Easy (4)**  | nahi                         |
| solo    | Sure       | ✓     | slow, ya median nahi | **Good (3)**  | nahi                         |
| solo    | Think so   | ✓     | —                    | **Hard (2)**  | nahi                         |
| solo    | No idea    | ✓     | —                    | **Hard (2)**  | nahi ("tukke ka inaam nahi") |
| solo    | Think so   | ✗     | —                    | **Again (1)** | nahi                         |
| solo    | No idea    | ✗     | —                    | **Again (1)** | nahi                         |
| solo    | **Sure**   | **✗** | —                    | **Again (1)** | **haan**                     |
| duel    | — (null)   | ✓     | —                    | **Hard (2)**  | nahi                         |
| duel    | — (null)   | ✗     | —                    | **Again (1)** | nahi                         |

Ye bhi ek **pure** function hai, aur iske tests **table-driven** honge: table ki har row ek test case.

**Ye kahan rahega? Ye faisla lena hai.** Section 2 yaad karo: scheduler confidence ke baare mein kuch nahi jaanta. Isliye `mapGrade` **`packages/scheduler` mein nahi** jaa sakta. Spec ise `packages/revision/src/grading/mapping.ts` mein rakhta hai, aur wo package abhi bana hi nahi. Chunk 2.6 mein decide karenge: `packages/revision` abhi sirf `mapGrade` ke saath bana dein, ya baad ke liye chhod dein.

---

## 11. Aaj kya NAHI bana rahe

| Cheez                            | Kab                                      |
| -------------------------------- | ---------------------------------------- |
| FSRS (`ts-fsrs`), SM-2           | Phase 1 mein shuru, Phase 2 mein live    |
| `card_state` table               | Task 3 (contract PR)                     |
| `recordReview()`, DB transaction | Phase 1, `packages/revision`             |
| `/api/review/*`, review screen   | Aaj mana hai (contract badalne wala hai) |
| Time zones, "aaj ka session"     | Phase 3, `packages/revision`             |

---

## 12. Docs vs code: liye gaye faisle

Task 2 mein ye sab tay ho gaye (branch `feat/scheduler`):

| #   | Spec kehta hai                                                                | ✅ Faisla                                                                                                                                                             |
| --- | ----------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Purity rules `.eslintrc`, `eslint-plugin-boundaries`, `dependency-cruiser` se | `packages/scheduler/eslint.config.mjs` mein built-in `no-restricted-properties/syntax/imports`. Saath mein `tsconfig` `base.json` se, jisme Node globals hain hi nahi |
| 2   | Commands `pnpm …`                                                             | **npm**                                                                                                                                                               |
| 3   | `03` §3: state ke **Zod schemas** `packages/scheduler` mein                   | **Phase 1 tak defer**, jab DB se pehli baar state padhi jaayegi                                                                                                       |
| 4   | Phase 0: "registry returns a stub"; §8 aur `05`: `get(version)` + `active`    | `createRegistry(schedulers, activeVersion)` → `{ active, get }`. Duplicate, unknown ya unregistered active version pe throw                                           |
| 5   | `stabilityDays` placeholder ke liye define nahi                               | Kabhi review nahi → `0`, warna `1`                                                                                                                                    |
| 6   | Galat `kind` ki state aaye toh kya ho, define nahi                            | **Throw**: `placeholder-v0 got a "fsrs" card state; use the scheduler that wrote it`                                                                                  |
| 7   | Purity test `vi.useFakeTimers()` se                                           | `src/purity.test.ts` ka scoped **clock/random bomb** (Proxy). Mutation checks se saabit kiya ki ye chhupi ghadi pakadta hai                                           |
| 8   | `mapGrade` kahan                                                              | Naya **`packages/revision`** (`src/grading/mapping.ts`), spec ki jagah. Types `@repo/contracts` aur `@repo/scheduler` se reuse                                        |

---

## 13. Shabdkosh

| Shabd              | Matlab                                                                   |
| ------------------ | ------------------------------------------------------------------------ |
| Spaced repetition  | Bhoolne se theek pehle revise karna, har baar bada gap                   |
| R (retrievability) | Kisi waqt pe yaad rehne ki probability (0–1)                             |
| S (stability)      | R ko 1 se 0.9 tak girne mein kitne din                                   |
| Grade              | 1 Again, 2 Hard, 3 Good, 4 Easy                                          |
| Lapse              | Seekhi hui cheez bhool jaana (pehle review ke baad Again)                |
| CardState          | Ek student ki ek question ki memory, JSON mein                           |
| Pure function      | Same input → same output; na ghadi, na random, na DB; input mutate nahi  |
| Fold / replay      | `initial()` se shuru karke log ki har row pe `next()` lagana             |
| Registry           | Version naam → scheduler                                                 |
| Literal union type | `1 \| 2 \| 3 \| 4` jaisa type, jisme sirf gini-chuni values allowed hain |
| Interface          | "Jo ye methods de, wo is type ka hai". Plug-in ka socket                 |
| ISO-8601           | `2026-10-01T09:00:00.000Z` jaisa date string (Z = UTC)                   |
| Walking skeleton   | Pehle poora loop patla-sa chalao, depth baad mein                        |

---

## 14. Check questions

Pehle khud socho, phir jawab kholo.

<details>
<summary>1. Scheduler ko confidence ("Sure / Think so") kyun nahi pata hona chahiye?</summary>

Taaki yaad ka maths aur product ke rules alag rahein. `mapGrade` (revision) signals ko grade mein badalta hai, aur scheduler sirf grade + time pe chalta hai. FSRS ko SM-2 se badlo toh product ke rules nahi badalte, aur product ka rule badlo toh scheduler nahi badalta.

</details>

<details>
<summary>2. <code>next()</code> ke andar <code>new Date()</code> likh diya toh kya-kya tootega?</summary>

Replay. Ek hi log do baar chalao toh alag `card_state` aayegi (section 3.2 ka experiment). Iske saath scheduler ka rebuild (placeholder se FSRS), nightly consistency check (I2), evaluation, aur exam mode ka future-time hisaab, sab toot jaayenge.

</details>

<details>
<summary>3. Placeholder grade ignore karta hai. Toh Phase 1 ka data bekaar nahi ho jaayega?</summary>

Nahi. `review_log` mein **asli grade** likha jaata hai. Phase 2 mein FSRS aayega toh `rebuildCardState` wahi log replay karke sahi FSRS state bana dega. Log sach hai, state sirf cache hai.

</details>

<details>
<summary>4. <code>CardState</code> mein dates string kyun hain, <code>Date</code> object kyun nahi?</summary>

`CardState` DB mein jsonb (JSON) banke store hota hai, aur JSON mein `Date` type hota hi nahi. ISO string JSON mein bina kuch khoye aati-jaati hai.

</details>

<details>
<summary>5. Pehla hi review "Again" ho toh <code>lapses</code> kyun nahi badhta?</summary>

Lapse ka matlab hai **seekhi hui** cheez bhoolna. Pehli baar galat hone ka matlab hai ki tumne abhi tak seekha hi nahi tha.

</details>

<details>
<summary>6. 22:00 IST se 06:00 IST tak kitne din hue? UTC calendar wala tareeka kyun galat hai?</summary>

0.3333 din (8 ghante). UTC calendar se ginti karo toh beech mein UTC midnight (05:30 IST) aane ki wajah se ye "1 din" ban jaata hai. Isliye hum `(later − earlier) / 86_400_000` hi use karte hain.

</details>

<details>
<summary>7. <code>vi.useFakeTimers()</code> purity test ke liye kaafi kyun nahi?</summary>

Fake timers ghadi ko sirf rok dete hain. `Date.now()` phir bhi chal jaata hai aur ek fixed value deta hai, toh test pass ho jaata hai. "Bomb" `Date` mein chhupi ghadi chhoote hi test fail kar deta hai.

</details>

<details>
<summary>8. <code>mapGrade</code> ko <code>packages/scheduler</code> mein kyun nahi daal sakte?</summary>

Kyunki usme confidence aur context (product ke concepts) hain, aur scheduler ko jaan-boojh ke inke baare mein kuch nahi pata. Wo `packages/revision` ka kaam hai.

</details>
