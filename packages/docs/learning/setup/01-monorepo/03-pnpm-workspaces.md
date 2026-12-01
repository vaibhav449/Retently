# 03: pnpm workspaces

## Pehle basics: package manager karta kya hai?

Har JavaScript project mein ek `package.json` hota hai jo batata hai ki project ko kaunse dusre packages (libraries) chahiye:

```json
// apps/realtime/package.json (chhota hissa)
"dependencies": {
  "ws": "catalog:",
  "zod": "catalog:"
},
"devDependencies": {
  "tsup": "catalog:",
  "typescript": "catalog:",
  "vitest": "catalog:"
}
```

- **dependencies**: program chalte waqt (runtime pe) chahiye. `ws` ke bina realtime server chalega hi nahi.
- **devDependencies**: sirf develop/build karte waqt chahiye. `typescript`, `tsup`, `vitest` production mein kisi kaam ke nahi.

Package manager (npm, yarn, pnpm) teen kaam karta hai:

1. Packages internet (npm registry) se download karta hai.
2. Unko `node_modules/` folder mein rakhta hai, taaki `import { WebSocket } from "ws"` kaam kare.
3. **Lockfile** (`pnpm-lock.yaml`) mein har package ka **exact** version aur hash likh deta hai, taaki tumhare laptop, Anurag ke laptop, CI aur Docker, sab jagah bilkul same versions install hon.

## pnpm hi kyun? npm kyun nahi?

### 1. Disk aur speed: global store

npm har project mein har package ki poori copy rakhta hai. 10 projects mein `typescript` hai to 10 copies.

pnpm har package ko computer pe **ek hi baar** ek global "store" mein rakhta hai, aur projects mein uska **hard link** banata hai (ek hi file, do jagah se dikhti hai). Isliye install tez hota hai aur disk kam lagti hai.

### 2. Strict `node_modules`: phantom dependencies band

Ye monorepo ke liye sabse bada fayda hai. npm saare packages ko `node_modules` ke top level pe "hoist" kar deta hai. Iska side effect: tum aisa package bhi import kar sakte ho jo tumhare `package.json` mein likha hi nahi. Isko **phantom dependency** kehte hain. Aaj chal jaata hai, kal kisi ne woh package hata diya to tumhara code toot jaata hai.

pnpm mein har package ko **sirf wahi** dikhta hai jo uske `package.json` mein likha hai. Tumhare repo mein dekho:

```
apps/realtime/node_modules/   →  @repo  @types  eslint  tsup  tsx  typescript  vite  vitest  ws  zod
apps/worker/node_modules/     →  @repo  @types  amqplib  eslint  tsup  tsx  typescript  vite  vitest  zod
```

`ws` sirf realtime mein hai, worker mein nahi. Agar worker mein galti se `import { WebSocket } from "ws"` likh diya, to error turant aayega. Neeche "khud karke dekho" mein try karna.

---

## Workspace kaise banta hai: `pnpm-workspace.yaml`

```yaml
# pnpm-workspace.yaml
packages:
  - apps/*
  - packages/*
```

Bas itna. pnpm ab `apps/` aur `packages/` ke andar har folder ko ek **workspace package** maanta hai, agar usme `package.json` hai. Har package ka naam uske `package.json` ke `name` field se aata hai (`@repo/realtime`, `@repo/contracts`...).

> `@repo/` sirf ek naam ka prefix (scope) hai. Ye npm pe publish nahi hote. `@repo` Turborepo ki convention hai. Baad mein product ka naam tay hone pe badla ja sakta hai.

## `workspace:*`: packages ko aapas mein jodna

```json
// apps/realtime/package.json
"devDependencies": {
  "@repo/contracts": "workspace:*"
}
```

`workspace:*` ka matlab: "ye package internet se mat laao, isi repo ke `packages/contracts` folder se jodo". pnpm ek **symlink** (shortcut) bana deta hai:

```
$ ls -la apps/realtime/node_modules/@repo/
contracts         -> /e/idea fatte/notes/packages/contracts
eslint-config     -> /e/idea fatte/notes/packages/eslint-config
typescript-config -> /e/idea fatte/notes/packages/typescript-config
```

Iska fayda: `packages/contracts/src/ws.ts` mein kuch bhi badlo, realtime ko **turant** naya code mil jaata hai. Na publish, na reinstall. (Windows pe pnpm symlink ki jagah "junction" banata hai. Kaam same karta hai.)

> **Ek sawaal:** contracts `devDependencies` mein kyun hai, `dependencies` mein kyun nahi, jabki realtime usko runtime pe use karta hai? Kyunki build ke time `tsup` contracts ka code realtime ke bundle (`dist/index.js`) ke andar hi daal deta hai. Production mein contracts alag se chahiye hi nahi. Poori kahani [chapter 05](05-internal-packages.md) mein hai.

---

## Catalog: ek jagah versions

Socho 5 packages `typescript` use karte hain. Agar har `package.json` mein alag version likha, to kabhi na kabhi koi `6.0.3` pe hoga aur koi `5.9`, aur ajeeb bugs aayenge. **Catalog** isko solve karta hai:

```yaml
# pnpm-workspace.yaml
catalog:
  typescript: 6.0.3
  zod: 4.6.7
  vitest: 5.0.5
  # ...baaki sab
```

```json
// har package.json mein
"typescript": "catalog:"
```

`catalog:` ka matlab: "version catalog se lo". Version badalna ho to **sirf `pnpm-workspace.yaml`** mein badlo aur `pnpm install` chalao. Saare packages ek saath upgrade.

Lockfile mein bhi catalog dikhta hai:

```yaml
# pnpm-lock.yaml (shuru ka hissa)
catalogs:
  default:
    "@types/node":
      specifier: 24.19.2
      version: 24.19.2
```

Root `package.json` mein `turbo` aur `prettier` ke versions seedhe likhe hain (catalog mein nahi), kyunki woh sirf root pe use hote hain. Catalog un cheezon ke liye hai jo kai packages share karte hain.

---

## `--filter`: ek package ke saath kaam karna

Monorepo mein aksar sirf ek package pe kaam karna hota hai:

```bash
pnpm --filter @repo/realtime test          # sirf realtime ke tests
pnpm --filter @repo/web dev                # sirf web chalao
pnpm --filter @repo/worker add pino        # sirf worker mein naya package
pnpm --filter @repo/worker remove pino     # hatao
pnpm --filter "./apps/*" build             # saari apps (folder pattern)
pnpm --filter "@repo/web..." build         # web + jin packages pe web depend karta hai
pnpm -r exec node --version                # har package mein ek command (-r = recursive)
```

> Shared versions ke liye pehle catalog mein entry daalo, phir `package.json` mein `"pino": "catalog:"` likho aur `pnpm install` chalao.

---

## Lockfile aur `--frozen-lockfile`

`pnpm install` lockfile ko update kar sakta hai, jaise naye versions resolve karna. Tumhare laptop pe ye theek hai. Lekin CI aur Docker mein hum chahte hain ki **bilkul wahi** install ho jo lockfile mein likha hai:

```bash
pnpm install --frozen-lockfile
```

Agar `package.json` aur lockfile match nahi karte, to ye command **fail** ho jaati hai, chupchaap kuch alag install nahi karti. Isliye rule hai: **`package.json` badla to `pnpm install` chalao aur `pnpm-lock.yaml` bhi commit karo.** Warna CI mein `ERR_PNPM_OUTDATED_LOCKFILE` error aayega.

---

## pnpm 10 ki security: install scripts band

Kuch npm packages install hote waqt apni script chalate hain (`postinstall`). Ye supply-chain attacks ka purana raasta hai: koi malicious package tumhare laptop pe code chala de. pnpm 10 **by default koi bhi install script nahi chalata**, jab tak tum allow na karo.

Humare yahan do packages ki scripts skip hoti hain, aur dono unke bina theek kaam karte hain:

```yaml
# pnpm-workspace.yaml
ignoredBuiltDependencies:
  - esbuild
  - unrs-resolver
```

Agar kabhi koi package bole ki usko build script chahiye (jaise `sharp` ya `bcrypt`), to `pnpm approve-builds` chalao. Ye poochta hai kisko allow karna hai.

---

## Root `package.json` ke khaas fields

```json
{
  "name": "study-workspace",
  "private": true,
  "packageManager": "pnpm@10.19.0",
  "engines": { "node": ">=24.11.0" }
}
```

| Field            | Kyun                                                                                          |
| ---------------- | --------------------------------------------------------------------------------------------- |
| `private: true`  | Galti se poora repo npm pe publish na ho                                                      |
| `packageManager` | Sab (tum, Anurag, CI) same pnpm version use karein. CI ka `pnpm/action-setup` yahi padhta hai |
| `engines`        | Node 24.11 se purana ho to warning                                                            |

---

## Commands cheat sheet

| Command                            | Kaam                                       |
| ---------------------------------- | ------------------------------------------ |
| `pnpm install`                     | Sab install (lockfile update ho sakta hai) |
| `pnpm install --frozen-lockfile`   | Exact lockfile se install (CI, Docker)     |
| `pnpm --filter <pkg> add <dep>`    | Ek package mein dependency add             |
| `pnpm --filter <pkg> add -D <dep>` | Dev dependency add                         |
| `pnpm --filter <pkg> <script>`     | Ek package ki script chalao                |
| `pnpm ls -r --depth -1`            | Workspace ke saare packages                |
| `pnpm why <dep>`                   | Ye dependency kahan se aayi                |
| `pnpm outdated -r`                 | Kaunse packages purane hain                |

---

## Khud karke dekho

**Experiment 1: phantom dependency pakdo**

1. `apps/worker/src/index.ts` ke top pe ye line daalo: `import { WebSocket } from "ws";`
2. Chalao: `pnpm --filter @repo/worker typecheck`
3. Error aayega: `Cannot find module 'ws'`. Kyunki `ws` worker ki dependency nahi hai. npm hota to shayad chal jaata, aur bug baad mein pakda jaata.
4. Line hata do.

**Experiment 2: symlink ka jaadu**

1. `packages/contracts/src/health.ts` mein `serviceNameSchema` ke enum mein `"migrate"` add karo.
2. `apps/worker/src/index.ts` mein `service: "worker"` ko `service: "migrate"` karo, phir `pnpm --filter @repo/worker typecheck` chalao. Error nahi aayega, kyunki worker ko naya enum turant mil gaya. Na reinstall, na publish.
3. Dono changes wapas kar do.
