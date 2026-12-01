# 01: Monorepo kya hota hai?

## Problem se shuru karte hain

Humare project mein **teen alag programs** chalte hain:

| App             | Kaam                                        | Kahan chalta hai     |
| --------------- | ------------------------------------------- | -------------------- |
| `apps/web`      | Website (Next.js)                           | port 3000            |
| `apps/realtime` | WebSocket server: live messages, aage duels | port 4000            |
| `apps/worker`   | Background kaam: RabbitMQ se aane wali jobs | koi public port nahi |

Teeno ko kuch cheezein **share** karni padti hain. Example: realtime server aur browser, dono ko pata hona chahiye ki WebSocket message ka shape kya hai: `{ type, payload, request_id }`. Ye shape humne **ek hi jagah** likha hai:

```ts
// packages/contracts/src/ws.ts
export const wsEnvelopeSchema = z.object({
  type: z.string().min(1),
  payload: z.unknown(),
  request_id: z.string().min(1).optional(),
});
```

Ab sawaal ye hai: teen apps aur ek shared code, inko rakhein kahan?

### Option 1: Polyrepo (har cheez ka alag repo)

```
github.com/hum/web          ← apna package.json, apna lockfile
github.com/hum/realtime     ← apna package.json, apna lockfile
github.com/hum/worker       ← apna package.json, apna lockfile
github.com/hum/contracts    ← shared code, npm pe publish karna padega
```

Socho tumne message shape mein ek naya field add kiya. Ab karna padega:

1. `contracts` repo mein change karo, version badhao (1.2.0 → 1.3.0), npm pe **publish** karo.
2. `realtime` repo mein `contracts@1.3.0` install karo, code update karo, PR banao.
3. `web` repo mein yahi sab dobara.
4. Agar koi ek step bhool gaya, to web purana shape bhejega aur realtime naya expect karega. **Production mein bug.**

Chaar PR, ek publish, aur hamesha ye darr ki kahin versions mismatch na ho jaayein.

### Option 2: Monorepo (sab ek repo mein)

```
notes/                       ← ek hi git repo
├── apps/web
├── apps/realtime
├── apps/worker
└── packages/contracts       ← shared code, publish ki zaroorat hi nahi
```

Wahi change ab: `packages/contracts/src/ws.ts` edit karo, aur **usi PR** mein realtime aur web bhi update karo. TypeScript turant bata deta hai ki kahan-kahan code toota. Ek PR, ek review, ek merge. Isko **atomic change** kehte hain: ya to poora change jaata hai, ya kuch nahi.

---

## Monorepo ≠ Monolith (yahan sab confuse hote hain)

|              | Monolith                 | Monorepo                                    |
| ------------ | ------------------------ | ------------------------------------------- |
| Kya hai      | Ek hi bada program       | Ek repo mein **kai alag** programs          |
| Deploy       | Ek cheez deploy hoti hai | Har app alag-alag deploy ho sakti hai       |
| Humare yahan | Nahi                     | web, realtime, worker: 3 alag Docker images |

Monorepo sirf **code rakhne ka tareeka** hai. Apps phir bhi alag-alag chalti aur deploy hoti hain. Humari deploy pipeline (`.github/workflows/deploy.yml`) bhi 4 alag images banati hai: `web`, `realtime`, `worker` aur `migrate`.

---

## Fayde

1. **Atomic changes:** upar dekha. Shared code aur uske users ek saath badalte hain.
2. **Ek lockfile:** `pnpm-lock.yaml` poore repo ka ek hai. Matlab sab apps ek hi `zod`, ek hi `typescript` version use karti hain.
3. **Shared tooling:** ek TypeScript config (`packages/typescript-config`), ek ESLint config (`packages/eslint-config`), ek Prettier config. Har app mein copy-paste nahi.
4. **Refactor aasaan:** kisi shared function ka naam badlo, aur saare users usi commit mein update.
5. **Ek CI pipeline:** `.github/workflows/ci.yml` poore repo ko ek saath check karti hai.
6. **Naye developer ka onboarding:** `pnpm install` chalao aur sab kuch ready. Anurag ke liye bhi yahi hoga.

## Nuksaan, aur humne unko kaise handle kiya

| Problem                      | Kya hota hai                                          | Humara solution                                                               |
| ---------------------------- | ----------------------------------------------------- | ----------------------------------------------------------------------------- |
| Har change pe sab kuch build | CI slow ho jaata hai                                  | **Turborepo caching** ([chapter 04](04-turborepo.md))                         |
| Dependency gadbad            | Ek package ki dependency doosre ko galti se mil jaaye | **pnpm ka strict node_modules** ([chapter 03](03-pnpm-workspaces.md))         |
| Docker image mein poora repo | Images bhaari aur slow                                | **`turbo prune`** ([02-docker/03](../02-docker/03-optimisation-deep-dive.md)) |
| Boundaries tootna            | Koi bhi kisi ka bhi andar ka code import kar le       | Har package ka `exports` field ([chapter 05](05-internal-packages.md))        |
| Version chaos                | Har package alag version maange                       | **pnpm catalog** ([chapter 03](03-pnpm-workspaces.md))                        |

---

## Is repo mein monorepo ke teen hisse

Monorepo apne aap kuch nahi karta. Teen tools milke isko kaam ka banate hain:

```
┌──────────────────────────────────────────────────────────────┐
│ 1. pnpm workspaces   → kaunse folders packages hain, aur      │
│                        unko ek dusre se jodna (link karna)    │
│ 2. Turborepo         → kaun sa task kis order mein chalega,   │
│                        aur kya cache se utha lena hai         │
│ 3. Shared configs    → TypeScript, ESLint, Prettier ek jagah  │
└──────────────────────────────────────────────────────────────┘
```

Agle chapter mein repo ka poora tour karte hain.

---

## Khud karke dekho

Ye experiment dikhata hai ki monorepo mein shared code badalne se kya hota hai.

1. `packages/contracts/src/ws.ts` kholo aur `type: z.string().min(1),` ko `kind: z.string().min(1),` kar do.
2. Terminal mein chalao: `pnpm typecheck`
3. Dekho: `apps/realtime/src/server.ts` mein errors aayenge, kyunki wahan `send(ws, { type: "error", ... })` likha hai aur ab `type` field exist hi nahi karta. **Ek file badli, aur TypeScript ne doosre app mein toota hua code pakad liya.** Polyrepo mein ye bug production tak pahunch sakta tha.
4. Change wapas kar do (`kind` → `type`) aur `pnpm typecheck` dobara chalao. Sab green.
