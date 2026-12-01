# 04: Turborepo

## Problem

Humare paas 5 packages hain jinme scripts hain (web, realtime, worker, contracts, db), aur har ek mein 3-4 tasks (lint, typecheck, test, build). Bina kisi tool ke:

- **Order:** kaun pehle chale? Agar kal koi app kisi package ke build pe depend kare, to package pehle build hona chahiye.
- **Speed:** jo tasks ek dusre pe depend nahi karte, woh **ek saath** (parallel) chalne chahiye.
- **Duplicate kaam:** agar `contracts` mein kuch nahi badla, to uske tests dobara kyun chalein?

Turborepo (`turbo`) teeno solve karta hai.

## `turbo.json` line by line

```json
{
  "$schema": "./node_modules/turbo/schema.json",
  "ui": "tui",
  "tasks": {
    "build": {
      "dependsOn": ["^build"],
      "outputs": [".next/**", "!.next/cache/**", "dist/**"]
    },
    "transit": {
      "dependsOn": ["^transit"]
    },
    "lint": {
      "dependsOn": ["transit"]
    },
    "typecheck": {
      "dependsOn": ["transit"]
    },
    "test": {
      "dependsOn": ["transit"]
    },
    "dev": {
      "cache": false,
      "persistent": true
    }
  }
}
```

### Task ka naam = `package.json` ki script

`pnpm turbo run build` chalane pe turbo har package mein dekhta hai ki `build` naam ki script hai ya nahi. Hai to chalata hai, nahi hai to us package ko skip karta hai. `contracts` mein `build` script nahi hai (uski zaroorat hi nahi, chapter 05 dekho), isliye build mein sirf web, realtime, worker aur db chalte hain.

Root `package.json` ke scripts bas turbo ko bulate hain:

```json
"build": "turbo run build",
"check": "turbo run lint typecheck test && prettier --check ."
```

### `dependsOn: ["^build"]`: caret (`^`) ka matlab

`^build` = "mera build chalane se pehle, **meri dependencies** ka build chalao". Jaise kal agar `realtime` kisi aise package pe depend kare jiska `build` script ho, to turbo pehle us package ko build karega, phir realtime ko.

Bina `^` ke (`"dependsOn": ["lint"]`) matlab hota: "**isi package** ka lint pehle chalao".

### `outputs`: cache mein kya save karna hai

Build ke baad turbo ye folders save kar leta hai: `dist/**` (realtime, worker, db) aur `.next/**` (web, lekin `.next/cache` nahi, woh bahut bada hota hai). Agli baar cache hit hua to turbo build chalaye bina ye folders wapas rakh deta hai.

### `dev`: cache band, persistent

`dev` server kabhi khatam nahi hota (`persistent: true`), aur uska output cache karne ka koi matlab nahi (`cache: false`).

### `transit`: thoda advanced, lekin zaroori trick

Humare `contracts` package ka koi build step nahi hai. Woh TypeScript source seedha share karta hai. Ab socho:

1. Tumne `packages/contracts/src/ws.ts` badla.
2. `realtime` ka typecheck us file pe depend karta hai, kyunki realtime use import karta hai.
3. Lekin agar `typecheck` sirf apne package ki files dekh ke cache hota, to turbo sochta "realtime mein to kuch nahi badla" aur **purana (galat) result cache se de deta**.

`transit` ek nakli task hai jo kisi package mein script ke roop mein exist nahi karta. Lekin `"dependsOn": ["^transit"]` ki wajah se ye dependency graph mein neeche tak jaata hai. Jab `typecheck` `transit` pe depend karta hai, to realtime ke typecheck ki "fingerprint" (hash) mein `contracts` ki files bhi shamil ho jaati hain. `contracts` badla → realtime ka cache invalid → typecheck dobara chalega. **Sahi result, aur cache bhi kaam karta hai.**

Ye Turborepo ke official docs ka pattern hai, un packages ke liye jo build nahi hote.

---

## Caching: turbo ka asli jaadu

Har task chalane se pehle turbo ek **hash** (fingerprint) banata hai, in sab ko milake:

- us package ki saari files (jo git mein track hongi)
- dependencies ke hashes
- `turbo.json` ka config
- declared environment variables

Agar yahi hash pehle dekha hai, to task **chalata hi nahi**: purane logs dikha deta hai aur `outputs` wapas rakh deta hai.

Tumhare laptop pe asli result:

```
$ pnpm turbo run build      # pehli baar
 Tasks:    4 successful, 4 total
Cached:    0 cached, 4 total
  Time:    11.867s

$ pnpm turbo run build      # dobara, kuch badle bina
 Tasks:    4 successful, 4 total
Cached:    4 cached, 4 total
  Time:    208ms >>> FULL TURBO
```

**11.9 second se 0.2 second.** Jab sab cache se aata hai to turbo `FULL TURBO` likhta hai.

- Cache kahan hai? Repo ke root mein `.turbo/cache/` (gitignored).
- Cache ko ignore karke zabardasti chalana ho: `pnpm turbo run build --force`
- CI mein bhi cache use hota hai. `ci.yml` mein `actions/cache` step `.turbo/cache` ko ek run se agle run tak bachata hai.

---

## Filters: kis package pe chalana hai

```bash
pnpm turbo run test --filter=@repo/realtime        # sirf realtime
pnpm turbo run build --filter=@repo/web...         # web + uski dependencies
pnpm turbo run typecheck --filter=...@repo/contracts   # contracts + jo contracts ko use karte hain
pnpm turbo run lint --filter="[main]"              # sirf woh packages jo main branch ke baad badle
```

`--dry` lagao to turbo chalata nahi, sirf batata hai kya chalega:

```
$ pnpm turbo run typecheck --filter=...@repo/contracts --dry
Packages in Scope
@repo/contracts packages\contracts
@repo/realtime  apps\realtime
@repo/web       apps\web
@repo/worker    apps\worker
```

Dekho: `contracts` badalne pe kaun-kaun affected hai, turbo graph se khud nikal leta hai.

---

## Environment variables: strict mode

Turbo 2 by default **strict mode** mein chalta hai. Task ko sirf woh environment variables milte hain jo `turbo.json` mein declare kiye gaye hain (plus kuch system wale jaise `PATH`). Kyun? Kyunki env var badalne se build ka result badal sakta hai, aur turbo ko pata hona chahiye ki woh hash ka hissa hai.

Abhi humein iski zaroorat nahi:

- `realtime`, `worker` aur `db` dev mein apni env khud `.env` se padhte hain (`tsx --env-file-if-exists=../../.env`). Ye process ke andar hota hai, turbo ke filter se nahi guzarta.
- Next.js ke `NEXT_PUBLIC_*` variables turbo apne aap pehchaan leta hai.

Jab kabhi build ke time koi env var chahiye ho (jaise Sentry ka DSN), to declare karna:

```json
"build": {
  "dependsOn": ["^build"],
  "env": ["SENTRY_DSN"],
  "outputs": [".next/**", "!.next/cache/**", "dist/**"]
}
```

---

## `turbo prune`: preview

Docker image banate waqt hum poora repo nahi bhejna chahte, sirf woh hissa jo ek app ko chahiye. `turbo prune @repo/realtime` ek chhota repo bana deta hai jisme sirf realtime aur uske packages hote hain. Iski poori kahani [02-docker/03](../02-docker/03-optimisation-deep-dive.md) mein hai.

---

## TUI

`pnpm dev` chalane pe turbo ek terminal UI kholta hai. Bayein taraf tasks ki list (`@repo/web:dev`, `@repo/realtime:dev`...) hoti hai. Arrow keys se kisi pe jao aur uske logs dekho. Bahar aane ke liye `Ctrl+C`.

---

## Khud karke dekho

1. `pnpm build` chalao, phir dobara chalao. Dusri baar `FULL TURBO` dikhega.
2. `packages/contracts/src/ws.ts` mein koi comment add karo, aur `pnpm typecheck` chalao. Dekho kaunse packages "cache miss" hue: contracts, realtime, web, worker. Lekin `db` cache se aaya, kyunki woh contracts use nahi karta. Ye `transit` ka kaam hai.
3. Comment hata do.
