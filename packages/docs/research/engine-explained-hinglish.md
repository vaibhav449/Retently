**In one sentence:** Retently ka engine ek tuition teacher ke register jaisa hai. Har student ka har answer register mein likha jaata hai, aur kuch fixed hisaab (formulas) usi register se nikaalte hain ki student ko kya yaad hai, kya aata hai, kahan woh confident hokar galat hai, aur kal kya padhna chahiye.

**The picture to hold:** Ek tuition teacher hai jiske paas har student ka ek register hai. Har sawaal ke baad woh ek line likhti hai: sawaal kaunsa tha, jawab sahi tha ya galat, student ne pehle kitna bharosa bataya, kaunsa option chuna, kitna time laga. Teacher kabhi purani line mitaati nahi. Woh sirf naye notes jodti hai, aur har decision register padh ke kuch fixed rules se leti hai. Neeche har level par yahi register aur yahi teacher rahenge.

---

## 0 · Kitchen table: poora engine ek kahani mein

Socho tum ek achhi tuition teacher ho aur tumhare paas 30 bachche hain. Har bachche ke liye tum kuch cheezein dimaag mein rakhti ho:

1. **Kya isko yeh sawaal abhi yaad hai?** Kal padhaya tha toh aaj yaad hoga. Ek mahine baad shayad nahi.
2. **Poora chapter kitna yaad hai?** Chapter ke sab sawaalon ko milaake ek andaza.
3. **Kya isko chapter sach mein aata hai, ya tukka laga?** "Pakka pata hai" bolkar sahi kiya, toh aata hai. "Pata nahi" bolkar sahi kiya, toh shayad tukka tha.
4. **Sawaal mushkil tha ya bachcha kamzor hai?** Ek sawaal sab galat karte hain toh sawaal mushkil hai. Ek bachcha sab galat karta hai toh bachche ko help chahiye.
5. **Kya iske dimaag mein koi galat idea baith gaya hai?** "Pakka pata hai" bolke galat answer, aur woh bhi do alag sawaalon mein.
6. **Jab yeh "pakka" bolta hai, kya sach mein pakka hota hai?** Kuch bachche hamesha over-confident hote hain.
7. **Ab naya kya padhaaun?** Woh chapter jiske pehle wale chapter isko aate hain aur yaad bhi hain.
8. **Aaj ke 30 minute mein kya-kya karwaaun?** Jo sabse zyada faayda de, woh pehle.
9. **Yeh notes kis chapter ke hain?** Notes padh ke chapter pehchaanna.
10. **Mera andaza kitna sahi nikla?** Baad mein check karna ki meri predictions kitni sahi thi.

Retently yahi 10 kaam karta hai, bas computer par aur hisaab ke saath. Ek assistant bhi hai (LLM) jo sawaal likhta hai aur hints deta hai. Par usko register mein numbers likhne ki permission nahi hai. Numbers sirf teacher ke fixed rules badalte hain.

---

## 1 · Newcomer: har kaam ka asli naam, register se jod ke

Pehle teen words jo baar-baar aayenge:

- **Event log:** woh register jismein lines sirf judti hain, mitti kabhi nahi. Ise "append-only" kehte hain.
- **Deterministic:** same register aur same rules dene par har baar same answer aata hai. Ismein koi randomness nahi hoti.
- **Replay:** register shuru se dobara padh ke saare numbers phir se nikaalna. Agar rules deterministic hain, toh replay hamesha same result dega.

Har formula mein **o** ka matlab hai answer ka nateeja: sahi = 1, galat = 0.

### Kaam 1: kya yeh sawaal yaad hai? → **FSRS-6**

**Mechanism pehle.** Yaad ek ghatti hui cheez hai. Revise karte hi pakki hoti hai, phir dheere-dheere fade hoti hai. Sahi time par revise karo toh agli baar fade aur slow hota hai. Tum ise ek glass ki tarah socho jismein chhota sa ched hai. Har revision glass bharta hai aur ched ko thoda chhota kar deta hai.

Har sawaal ke liye teen numbers rakhte hain:

- **R (retrievability):** abhi yaad aane ka chance, 0 se 1. Glass mein kitna paani bacha hai.
- **S (stability):** kitne din mein yaad 90% par aa jaati hai. Ched kitna chhota hai.
- **D (difficulty):** 1 se 10, yeh sawaal is student ke liye kitna mushkil hai.

```
R(t, S) = (1 + f · t / S) ^ (−w20)        f = 0.9 ^ (−1/w20) − 1
```

**t** ka matlab hai pichhle revision se kitne din hue. Formula aisa bana hai ki **jab t = S, tab R = 0.90**. Toh agar S = 10 din hai, toh 10 din baad yaad 90% par hogi, aur tab review "due" ho jaata hai. **w0 se w20** formula ke 21 fixed numbers hain, jinke published default values hain.

Naam: **FSRS-6** (Free Spaced Repetition Scheduler, version 6). Yeh open-source hai aur Retently ke code mein pehle se hai.

### Kaam 2: poora chapter kitna yaad hai? → **Concept memory, R̄**

Chapter ke saare sawaalon ka R lo aur average nikaalo. Jo sawaal chapter ko zyada test karta hai, usko zyada weight do.

```
R̄(concept) = Σ w(i) · R(i)  /  Σ w(i)
```

Tumhare register ka udaharan: "Recursion" ke 3 sawaal hain, unke R = 0.9, 0.8, 0.4 hain, aur sabka weight 1 hai. Toh R̄ = 2.1 / 3 = **0.70**.

Is project mein **concept** ka matlab hai syllabus ka ek topic, jaise "Merge sort".

### Kaam 3: chapter sach mein aata hai ya tukka? → **BKT, confidence ke saath**

**Mechanism pehle.** Har jawab ek clue hai, proof nahi. Jo aata hai woh bhi kabhi slip kar sakta hai. Jo nahi aata woh bhi tukka laga sakta hai. Har clue ke baad hum apna andaza thoda sa khiskaate hain.

- **P(L):** "isko concept aata hai" ka chance. L ka matlab Learned.
- **G (guess):** aata nahi, phir bhi sahi kar diya, iska chance.
- **S (slip):** aata hai, phir bhi galat kar diya, iska chance. (FSRS wale S se alag cheez hai. Naam same hai, matlab alag.)
- **T (transit):** ek sawaal karne se seekh jaane ka chance.

```
Sahi:   P(L | sahi)  = P(L)(1 − S) / [ P(L)(1 − S) + (1 − P(L)) · G ]
Galat:  P(L | galat) = P(L) · S   / [ P(L) · S + (1 − P(L))(1 − G) ]
Phir:   P(L naya) = P(L | jawab) + (1 − P(L | jawab)) · T
```

Yeh formula ek sawaal poochta hai: "Jo hua, woh 'aata hai' wali duniya mein zyada natural hai ya 'nahi aata' wali duniya mein?" Usi hisaab se andaza khisakta hai.

**Hamara twist:** G aur S fixed nahi hain. Woh student ke bataaye confidence par depend karte hain.

| Confidence | G    | S    | Matlab                                        |
| ---------- | ---- | ---- | --------------------------------------------- |
| Sure       | 0.05 | 0.05 | Sahi ho ya galat, jawab bahut kuch batata hai |
| Think so   | 0.15 | 0.10 | Thoda kam batata hai                          |
| No idea    | 0.25 | 0.30 | Sahi jawab shayad tukka tha                   |

No idea mein G = 0.25 isliye hai kyunki 4 options hain, aur aankh band karke bhi 1/4 baar sahi aayega.

Ab hisaab khule mein karte hain. Shuru mein P(L) = 0.5 hai:

| Kya hua         | Naya P(L)                             |
| --------------- | ------------------------------------- |
| Sure + sahi     | 0.5×0.95 / (0.475 + 0.025) = **0.95** |
| No idea + sahi  | 0.5×0.70 / (0.35 + 0.125) = **0.74**  |
| No idea + galat | 0.5×0.30 / (0.15 + 0.375) = **0.29**  |
| Sure + galat    | 0.5×0.05 / (0.025 + 0.475) = **0.05** |

Dekho, sahi jawab dono baar hai, par andaza alag hai: 0.95 vs 0.74. Confidence ne yeh farak daala. Jab P(L) ≥ 0.95 ho jaata hai, toh concept ko "mastered" maante hain.

Naam: **BKT (Bayesian Knowledge Tracing)**. "Bayesian" ka matlab hai naye clue se puraana andaza update karna.

### Kaam 4: sawaal mushkil hai ya student kamzor? → **Elo**

**Mechanism pehle.** Chess jaisa socho. Har student ki ek rating hai aur har sawaal ki bhi ek rating hai. Student jeeta, matlab sahi kiya, toh student ki rating thodi badhti hai aur sawaal ki thodi girti hai. Ulta hua toh ulta. Jeet jitni unexpected ho, utna bada jump hota hai.

```
P(sahi) = 1/k + (1 − 1/k) · σ(θ − b)
θ ← θ + K · (o − P)          b ← b − K · (o − P)
K(n) = a / (1 + c · n)
```

- **θ (theta):** student ki ability.
- **b:** sawaal ki difficulty. Yeh sab students ke liye ek hi hoti hai.
- **σ (sigma):** ek function jo kisi bhi number ko 0 aur 1 ke beech le aata hai.
- **1/k:** guess ka floor. 4 options hain toh 0.25.
- **K:** jump ka size. Shuru mein bada hota hai, aur jaise-jaise answers (n) badhte hain, chhota hota jaata hai, kyunki tab tak rating par bharosa ban chuka hota hai.

Hisaab: θ = 0, b = 0. Toh σ(0) = 0.5, aur P = 0.25 + 0.75×0.5 = **0.625**. Maan lo K = 0.4.

- Student sahi kare: o − P = 0.375. θ badh ke 0.15, aur b gir ke −0.15.
- Student galat kare: o − P = −0.625. θ gir ke −0.25.

Time bhi dekhte hain: **z = ln(time) − (β − τ)**. β wo time hai jo yeh sawaal aam taur par leta hai, aur τ student ki speed hai. z chhota hai toh jawab fluent tha.

### Kaam 5: galat idea baitha hai kya? → **Misconception count**

**Mechanism pehle.** Har galat option kisi khaas galat soch se bana hai. Udaharan ke liye, "merge sort ka time n² hai" ek specific galti hai. Jab student woh option chunta hai, hum us galat soch ke khaate mein points daalte hain, aur points confidence ke hisaab se hote hain.

```
α ← α + w      (jab us misconception wala option chuna)
w: Sure = 1,  Think so = 0.5,  No idea = 0.1
Flag karo jab: α / (α + β) > τ   AUR   kam se kam 2 alag sawaal
```

**α** ka matlab hai "galat idea hai" ke points. **β** ka matlab hai "galat idea nahi hai" ke points, jo tab badhte hain jab student usi cheez ko test karne wale sawaal sahi karta hai. Pairing ko **Beta(α, β)** kehte hain. Yeh do counters ka joda hai jinka ratio ek andaza deta hai.

Hisaab: maan lo shuru mein α = 0 aur β = 1 hai (example values). Sawaal 1 mein "Sure + woh galat option" aaya, toh α = 1. Sawaal 2 mein "Think so + wahi galti" aayi, toh α = 1.5. Ab ratio = 1.5 / 2.5 = 0.6, aur galti do alag sawaalon par dikhi hai. Agar τ = 0.5 hai, toh flag ho jaata hai.

Flag ke baad turant clear correction dete hain, aur **1 se 7 din ke andar re-test** karte hain. Re-test jaldi kyun? Research kehti hai ki confident galtiyan feedback se zyada theek hoti hain (0.28 vs 0.19), par kuch hafton mein wapas aa jaati hain.

### Kaam 6: "Sure" sach mein sure hai? → **Calibration**

Confidence ko ek number maan lo: **Sure = 0.90, Think so = 0.67, No idea = 0.33**. Isko **p** kehte hain.

```
Bias  = mean(p − o)          0 se zyada → over-confident
Brier = mean((p − o)²)        jitna kam, utna achha
Sure-accuracy = P(sahi | Sure)
F = P(Sure | galat)           → hamara misconception rate
```

Hisaab: ek student ne 10 baar "Sure" bola aur 6 baar sahi kiya. Toh Sure-accuracy 0.6 hai, jabki usne claim 0.9 ka kiya tha. Bias +0.3 hai, matlab woh over-confident hai. Brier ek jawab ke liye: Sure + galat = (0.9 − 0)² = 0.81, jo bura score hai. Sure + sahi = (0.9 − 1)² = 0.01, jo achha score hai.

### Kaam 7: naya kya padhaayein? → **Ready-to-learn set**

**Mechanism pehle.** Seedhi ki agli step par hi pair rakha ja sakta hai. "Merge sort" tab padhaao jab "Recursion" aur "Arrays" aate hon **aur** abhi bhi yaad hon.

```
ready(c)  ⇔  M(c) < 0.95
          AUR har prerequisite p ke liye:  M(p) ≥ 0.8  AUR  R̄(p) ≥ ρ
```

- **M:** BKT wala mastery.
- **R̄:** Kaam 2 wali concept memory.
- **ρ (rho):** "kitna yaad hona chahiye" ka threshold. Yeh baad mein tay hoga.
- **Prerequisite:** woh concept jo pehle aana zaroori hai.

Is idea ka naam **outer fringe** hai. Yeh Knowledge Space Theory se aaya hai, aur ALEKS naam ka bada product yahi use karta hai.

### Kaam 8: aaj ke 30 minute mein kya? → **Value per minute**

Har option ko ek score do: "har minute mein kitna faayda?". Phir sabse achhe wale se shuru karke tab tak bharte jao jab tak minute khatam na ho jaayein.

```
review(i) = w_c · ΔR(T) / minutes
new(c)    = w_c · P_learn · P_retain(T) + unlock bonus
```

- **w_c:** exam mein is concept ka weight, jo past papers se nikalta hai.
- **T:** exam ki date.
- **ΔR(T):** is revision se exam ke din yaad kitni badhegi.
- **P_learn:** seekhne ka chance.
- **P_retain:** exam tak yaad rehne ka chance.
- **Unlock bonus:** yeh concept seekhne se aage ke kitne concepts khulenge.

Hisaab: ek review 2 minute mein 0.2 ka faayda deta hai, yaani 0.10 per minute. Ek naya concept 5 minute mein 0.3 ka faayda deta hai, yaani 0.06 per minute. Toh review pehle aayega.

### Kaam 9: notes kis chapter ke hain? → **Tagging cascade**

Ek note ki line lo: "merge sort ki time complexity n log n hai". Isko concept list se jodna hai. Hum sasti, pakki methods se shuru karte hain aur mehngi methods ko last mein rakhte hain:

| Step | Kya karta hai                                                             | Kaun   |
| ---- | ------------------------------------------------------------------------- | ------ |
| 1    | Text saaf karna (lowercase, extra spaces hatana)                          | Rule   |
| 2    | Exact naam ya alias match: "merge sort", "mergesort"                      | Rule   |
| 3    | Thoda galat spelling bhi match: "merg sort"                               | Rule   |
| 4    | **BM25:** concept ki definition se words milaana                          | Rule   |
| 5    | **Embedding:** meaning ka match, sirf tab jab clearly ek hi concept jeete | Rule   |
| 6    | LLM, sirf list mein se chunna, 3 baar, majority wins, result save         | LLM    |
| 7    | Bacha hua kaam ek insaan dekhta hai                                       | Insaan |

- **Alias:** ek hi cheez ke doosre naam.
- **BM25:** ek search-engine scoring formula. Woh dekhta hai ki kaunse words match hue, aur rare words ko zyada value deta hai.
- **Embedding:** text ko numbers ki list mein badalna, taaki "jaisa matlab" ho toh numbers paas aayein.

### Kaam 10: hamara andaza kitna sahi tha? → **Evaluation metrics**

- **AUC:** ek random sahi jawab aur ek random galat jawab uthao. Model ne sahi wale ko zyada chance diya tha, iski probability hi AUC hai. 1.0 perfect hai, 0.5 sikka uchhaalne jaisa.
- **Log loss:** jo hua, us par model ne kitna chance diya tha, uska −ln. Model ne 0.9 kaha aur sahi nikla toh −ln(0.9) = 0.105, chhota penalty. Model ne 0.9 kaha aur galat nikla toh −ln(0.1) = 2.3, bada penalty. Confident galti sabse mehngi padti hai.
- **Calibration (ECE):** model ne jab "70%" kaha, kya sach mein 70% baar sahi hua?
- **Bootstrap 95% CI:** data ko baar-baar shuffle karke dekhna ki farak har baar dikhta hai ya bas luck tha.

---

## 2 · Practitioner: pieces kaise judte hain, aur kyun

**Flow:** answer aata hai → register mein ek line judti hai → Kaam 1–6 ke numbers update hote hain → Kaam 7–8 un numbers se agla plan banate hain. Kaam 9 shuru mein chalta hai, jab notes aate hain. Kaam 10 baad mein, report ke liye chalta hai.

**Do layers:**

- **Shared** (sab students ke liye ek): concepts, prerequisite edges, kaunsa sawaal kaunsa concept test karta hai, sawaal ki difficulty b.
- **Personal** (har student ka alag): D, S, R, R̄, P(L), misconceptions, calibration.

**Yeh design kyun choose kiya:**

- **Model training kyun nahi?** Research mein dekha gaya hai ki 10 lakh answers se kam data par yeh simple formulas deep learning models ke barabar ya unse behtar chalte hain. Aur inko explain karna aasaan hai, paper mein bhi aur student ko bhi.
- **LLM numbers kyun nahi badalta?** Temperature 0 par bhi LLM har run mein thoda alag answer deta hai. Isliye uska output pehle register mein save hota hai. Replay karte waqt LLM dobara call nahi hota, toh poora engine deterministic rehta hai.
- **Do thresholds (0.8 aur 0.95) kyun?** Agar ek hi number hota, toh memory thodi girte hi concept "ready" list se nikal jaata, aur thodi badhte hi wapas aa jaata. Ise flicker kehte hain. Do alag numbers us flicker ko rokte hain. Is trick ka naam **hysteresis** hai.
- **Random picks (ε) kyun?** Agar ranker hamesha same cheez chunega, toh jo cheez woh kabhi nahi chunta uska data kabhi nahi aayega, aur baad mein hum compare nahi kar paayenge. Isliye thode picks random hote hain, aur unka chance aur random seed log hota hai. Seed log hone se replay phir bhi same aata hai.

---

## 3 · Maintainer: kahan toot sakta hai

- **G aur S ki starting values hamara guess hain.** Sure ke liye 0.05/0.05 literature se mel khaata hai. Think so (0.15/0.10) aur No idea (0.25/0.30) humne tay kiye hain. Kisi published paper ne inko validate nahi kiya, isliye inko apne data par fit karna padega. Paper ka ek hissa yahi hai.
- **Galat prerequisite edge** poora "ready" list bigaad deti hai. Isko pakadne ka tareeka: agar ek concept par ready students baar-baar fail ho rahe hain, toh uski edge shayad galat hai.
- **Kharaab galat option:** agar ek option khud confusing likha gaya hai, toh woh students par misconception ka label laga dega. "Kam se kam 2 alag sawaal" wala rule isi se bachaata hai.
- **Elo mein constant K:** fixed jump size ya toh bahut slow hota hai ya rating ko hilaata rehta hai. Isliye K(n) chhota hota jaata hai.
- **Thresholds** (τ, ρ, embedding ka δ, Elo ke a aur c) har course mein alag behave kar sakte hain. Inko haath se nahi badalte. Register replay karke alag values try karte hain, aur jo sabse achha predict kare woh rakhte hain. Ise **grid search** kehte hain.
- **Sirf AUC dekhna khatarnaak hai.** Model sahi-galat ko achhe se alag kar sakta hai, par uske "70%" galat ho sakte hain. Isliye calibration bhi report karte hain.

---

## 4 · Specialist: model ki limits

- **Concept memory (R̄) sirf average hai.** Ek concept ki apni "stability" kya hogi, iska koi published model abhi nahi hai. Isko FSRS ke upar concept level par banana research contribution #4 hai.
- **BKT do states maanta hai: aata hai ya nahi aata.** "Galat cheez pakki aati hai" (misconception) teesri state honi chahiye. Abhi hum use alag counter se track karte hain. Aage chalke 3-state model ek option hai.
- **Hamara confidence options dikhne se pehle poocha jaata hai.** Isliye yeh sawaal ke baare mein prediction hai, option pehchaanne ka reaction nahi. Yeh research mein naya hai. Par iska matlab yeh bhi hai ki purani confidence research seedhe hamare case par apply nahi hoti, use test karna padega.
- **Misconception ka sahi hona aur galat soch ka badalna alag cheezein hain.** Ek study mein quiz ne correction yaad rakhwaaya, par galat belief kam nahi hua. Paper 3 delayed test se yahi check karega.

---

## Where the picture breaks

- Asli teacher mood, chehra aur context dekhti hai. Hamara engine sirf register ki lines dekhta hai.
- Teacher ka andaza flexible hota hai. Hamare rules versioned hain aur sirf replay ke baad badalte hain, chupke se kabhi nahi.
- Register mein line kabhi nahi mitti. Asli teacher galti se kuch bhool bhi jaati hai.

## Words introduced here

- **Event log / append-only:** register jismein sirf lines judti hain.
- **Deterministic:** same input par hamesha same output.
- **Replay:** register shuru se dobara chalaake numbers nikaalna.
- **R, S, D (FSRS):** yaad ka chance, kitne din tak tikegi, sawaal kitna mushkil hai.
- **Concept, R̄:** syllabus ka topic, aur us topic ki average yaad.
- **P(L), G, S, T (BKT):** aata hai ka chance, tukka, slip, seekhne ka chance.
- **θ, b, K (Elo):** student rating, sawaal rating, jump size.
- **α, β (Beta):** misconception ke haan aur na ke points.
- **Bias, Brier, F:** confidence kitna zyada hai, confidence kitna sahi hai, galat jawabon mein "Sure" ka hissa.
- **Prerequisite, outer fringe, hysteresis:** pehle aane wala concept, "ab ready" wali list, flicker rokne ke liye do thresholds.
- **w_c, T, ε:** exam weight, exam date, random picks ka chhota hissa.
- **Alias, BM25, embedding:** doosra naam, word-match score, meaning-match numbers.
- **AUC, log loss, ECE, bootstrap CI:** sahi-galat ko alag karna, confident galti ka penalty, "70%" sach mein 70% hai ya nahi, farak luck hai ya asli.

## What I left out / what nobody knows

- FSRS ka "sahi review ke baad S kitna badhta hai" wala lamba formula maine yahan nahi likha. Woh deck ke memory slide par hai, aur code mein already hai.
- Kya options se pehle poocha gaya confidence prediction behtar karta hai? **Abhi kisi ko nahi pata.** Yahi Paper 1 ka sawaal hai.
- G, S, τ, ρ ki sahi values bhi abhi kisi ko nahi pata. Woh hamare students ke data se hi niklengi.
