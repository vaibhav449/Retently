# 02: Multi-stage builds

## Single-stage ki problem

Sabse seedha Dockerfile aisa dikhega:

```dockerfile
FROM node:24-alpine
WORKDIR /app
COPY . .
RUN npm install -g pnpm && pnpm install
RUN pnpm turbo run build --filter=@repo/realtime
CMD ["node", "apps/realtime/dist/index.js"]
```

Chalega, lekin final image mein kya-kya hai?

- Saari devDependencies: TypeScript, ESLint, Vitest, tsup, Next.js ka compiler...
- Poora source code, saare packages (web ka bhi!)
- pnpm khud, aur install ka cache
- Aur jo chahiye tha: `dist/index.js` (4 KB) aur `ws` + `zod`

Humne asli mein naapa. Sirf dependencies install karne wali stage (bina source build kiye) hi itni badi hai:

| Image                                    | Size        |
| ---------------------------------------- | ----------- |
| realtime: install stage (saari deps)     | **656 MB**  |
| realtime: final image (jo ship hoti hai) | **248 MB**  |
| web: builder stage                       | **1.43 GB** |
| web: final image                         | **320 MB**  |

Badi image ka nuksaan: har deploy pe VM ko zyada download karna padta hai, registry mein zyada jagah, aur **attack surface** bada hota hai. Har extra tool ek extra security risk hai.

## Multi-stage ka idea

Kitchen socho. Khaana banane ke liye chulha, bartan, masale sab chahiye. Lekin customer ki plate pe sirf khaana jaata hai, bartan nahi.

Multi-stage Dockerfile mein **kai `FROM`** hote hain. Har `FROM` ek nayi stage shuru karta hai, saaf slate ke saath. Aakhri stage pichhli stages se **sirf zaroori files** `COPY --from=...` se uthati hai. Baaki sab peeche chhoot jaata hai, final image mein nahi aata.

### Chhota example pehle

```dockerfile
FROM node:24-alpine AS builder          # stage 1: kitchen
WORKDIR /app
COPY . .
RUN npm install && npm run build        # yahan saare tools hain

FROM node:24-alpine AS runner           # stage 2: plate (bilkul khaali shuruaat)
WORKDIR /app
COPY --from=builder /app/dist ./dist    # sirf built output uthaya
CMD ["node", "dist/index.js"]
```

`AS builder` stage ko naam deta hai. `COPY --from=builder` us stage se file uthata hai. Final image sirf aakhri stage (`runner`) hai.

---

## Humara asli Dockerfile: `apps/realtime/Dockerfile`

Isme 6 stages hain. Pehle naksha:

```
                    base  (node:24.21.0-alpine + pnpm)
         ┌────────────┼──────────────────┐
         ▼            ▼                  ▼
      pruner        deps             prod-deps
   (turbo prune)  (sab deps)      (sirf runtime deps)
         │            │                  │
         │  out/json ─┘ (deps aur prod-deps dono pruner se lete hain)
         │  out/full                     │
         └──────▶ builder ◀── deps       │
                  (dist/ banata hai)     │
                       │                 │
                       └──────┐   ┌──────┘
                              ▼   ▼
                             runner   ← sirf yahi ship hoti hai
```

Ab har stage:

### Stage 1: `base`, sabki common neev

```dockerfile
ARG NODE_VERSION=24.21.0

FROM node:${NODE_VERSION}-alpine AS base
ARG PNPM_VERSION=10.19.0
ENV PNPM_HOME=/pnpm \
    PATH=/pnpm:$PATH \
    TURBO_TELEMETRY_DISABLED=1
RUN npm install --global --no-update-notifier pnpm@${PNPM_VERSION}
WORKDIR /app
```

Node ka exact version (`.nvmrc` wala) aur pnpm ka exact version (`packageManager` wala). Teen stages (pruner, deps, prod-deps) isi pe banti hain, to ye kaam ek hi baar hota hai.

### Stage 2: `pruner`, repo ko chhota karna

```dockerfile
FROM base AS pruner
ARG TURBO_VERSION=2.11.9
RUN npm install --global --no-update-notifier turbo@${TURBO_VERSION}
COPY . .
RUN turbo prune @repo/realtime --docker
```

`turbo prune @repo/realtime --docker` poore repo mein se ek mini-repo banata hai `out/` folder mein: sirf realtime aur jin packages ki usko zaroorat hai. Ye `out/json/` (sirf `package.json` files + lockfile) aur `out/full/` (poora source) mein baant deta hai. Ye kyun zaroori hai, [chapter 03](03-optimisation-deep-dive.md) ka sabse important topic hai.

### Stage 3: `deps`, saari dependencies install

```dockerfile
FROM base AS deps
COPY --from=pruner /app/out/json/ .
RUN --mount=type=cache,id=pnpm-store,target=/pnpm/store \
    pnpm install --frozen-lockfile --store-dir=/pnpm/store
```

Dhyan do: yahan **sirf `package.json` files aur lockfile** copy hui hain, source code nahi. Isliye jab tak dependencies nahi badalti, ye layer cache se aati hai, chahe tum code kitna bhi badlo.

### Stage 4: `builder`, TypeScript compile

```dockerfile
FROM deps AS builder
COPY --from=pruner /app/out/full/ .
RUN pnpm turbo run build --filter=@repo/realtime
```

Ab source aaya, aur `tsup` ne `apps/realtime/dist/index.js` banaya. `FROM deps` ka matlab: deps stage ka sab kuch (node_modules) yahan already hai.

### Stage 5: `prod-deps`, sirf runtime ki dependencies

```dockerfile
FROM base AS prod-deps
COPY --from=pruner /app/out/json/ .
RUN --mount=type=cache,id=pnpm-store,target=/pnpm/store \
    pnpm install --frozen-lockfile --prod --filter=@repo/realtime --store-dir=/pnpm/store
```

`--prod` = devDependencies mat lao. `--filter=@repo/realtime` = sirf realtime ki. Result: `node_modules` mein **sirf `ws` aur `zod`**. (`--filter` kyun zaroori hai, ek trap ki kahani hai, chapter 03 mein.)

### Stage 6: `runner`, jo ship hoti hai

```dockerfile
FROM node:${NODE_VERSION}-alpine AS runner
ENV NODE_ENV=production
WORKDIR /app
COPY --from=prod-deps /app/node_modules ./node_modules
COPY --from=prod-deps /app/apps/realtime/node_modules ./apps/realtime/node_modules
COPY --from=builder /app/apps/realtime/package.json ./apps/realtime/package.json
COPY --from=builder /app/apps/realtime/dist ./apps/realtime/dist
USER node
EXPOSE 4000
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD wget -qO- http://127.0.0.1:4000/health > /dev/null || exit 1
CMD ["node", "--enable-source-maps", "apps/realtime/dist/index.js"]
```

Yahan **pnpm nahi, turbo nahi, TypeScript nahi, source nahi.** Sirf:

```
/app/
├── node_modules/                   ← pnpm ka store (ws, zod)
└── apps/realtime/
    ├── package.json                ← "type": "module" ke liye zaroori!
    ├── node_modules/               ← ws, zod ke links
    └── dist/index.js (+ .map)      ← humara bundled code
```

> **`package.json` kyun copy kiya?** `dist/index.js` ESM format mein hai (`import ... from "ws"`). Node ko kaise pata chale ki ye ESM hai? Bagal wale `package.json` mein `"type": "module"` se. Ye file na ho to Node ise purana CommonJS samjhega aur `import` pe crash karega. Chhoti si file, bada kaam.

`docker history` se dekho ki humara apna hissa kitna hai:

```
$ docker history sw-realtime:local
SIZE      CREATED BY
41kB      COPY /app/apps/realtime/dist ./apps/realtime/dist
20.5kB    COPY /app/apps/realtime/package.json ...
20.5kB    COPY /app/apps/realtime/node_modules ...
8.84MB    COPY /app/node_modules ./node_modules
...       (baaki: Node ka base image)
```

248 MB mein se humara hissa **~9 MB** hai. Baaki Node runtime hai, jo har Node image mein hoga hi.

---

## Web ki image: thodi alag

Next.js `output: "standalone"` ke saath build ke time khud ek **self-contained server** bana deta hai: `.next/standalone/` mein `server.js` aur sirf woh `node_modules` jo sach mein use hote hain. Isliye web ko alag `prod-deps` stage ki zaroorat nahi:

```dockerfile
FROM node:${NODE_VERSION}-alpine AS runner
ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    PORT=3000 \
    HOSTNAME=0.0.0.0
WORKDIR /app
COPY --from=builder --chown=node:node /app/apps/web/.next/standalone ./
COPY --from=builder --chown=node:node /app/apps/web/.next/static ./apps/web/.next/static
COPY --from=builder --chown=node:node /app/apps/web/public ./apps/web/public
USER node
CMD ["node", "apps/web/server.js"]
```

Static files (`.next/static`) aur `public/` standalone mein apne aap nahi aate, isliye alag copy kiye. Details chapter 03 mein.

## Migrate ki image: realtime jaisi

`packages/db/Dockerfile` bilkul realtime wale pattern pe hai, bas ek line extra hai: SQL migration files bhi copy hoti hain.

```dockerfile
COPY --from=builder /app/packages/db/drizzle ./packages/db/drizzle
CMD ["node", "--enable-source-maps", "packages/db/dist/migrate.js"]
```

Ye container chalta hai, migrations lagata hai, aur band ho jaata hai. Ise **one-off job** kehte hain.

---

## BuildKit ka bonus: parallel stages

`builder` aur `prod-deps` ek dusre pe depend nahi karte. Docker ka modern build engine (BuildKit) dono ko **ek saath** chalata hai. Build log mein `[builder ...]` aur `[prod-deps ...]` lines mix hoke dikhengi.

## Kisi ek stage ko dekhna: `--target`

```bash
docker build --target deps -f apps/realtime/Dockerfile -t realtime-deps .
docker run --rm -it realtime-deps sh      # andar jaake dekho kya-kya hai
```

Upar wale 656 MB isi tarah naape gaye the.

---

## Khud karke dekho

```bash
# repo root se
docker build -f apps/realtime/Dockerfile -t sw-realtime:local .
docker run --rm -p 4100:4000 sw-realtime:local
# doosre terminal mein:
curl localhost:4100/health
```

`-p 4100:4000` = laptop ka 4100 → container ka 4000. Container ke andar realtime hamesha 4000 pe sunta hai (wahan koi takraav nahi). Bahar tumne 4100 chuna, kyunki laptop pe 4000 busy hai.

Phir `docker run --rm sw-realtime:local id -un` chalao. Output `node` aayega: app root user se nahi chal rahi. Ye kyun zaroori hai, agle chapter mein.
