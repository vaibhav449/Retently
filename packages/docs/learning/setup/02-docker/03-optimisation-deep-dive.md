# 03: Optimisation deep dive

Pichhle chapter mein dekha ki stages kya hain. Ab dekhte hain ki har cheez **us tarah** kyun likhi gayi hai. Har rule ke peeche ek asli problem hai.

---

## Rule 1: jo kam badalta hai, woh pehle

Docker layers ka cache upar se neeche chalta hai. Koi layer badli to **uske neeche ki saari layers** dobara banti hain.

**Galat order:**

```dockerfile
COPY . .                  # koi bhi file badli → ye layer badli
RUN pnpm install          # → isliye har baar poora install (minute bhar)
RUN pnpm build
```

Ek comment badla, aur poora `pnpm install` dobara chala.

**Sahi order** (humare `deps` aur `builder` stages):

```dockerfile
COPY --from=pruner /app/out/json/ .     # sirf package.json files + lockfile
RUN pnpm install --frozen-lockfile      # ye tabhi chalega jab dependencies badlein
COPY --from=pruner /app/out/full/ .     # ab source code
RUN pnpm turbo run build                # code badla → sirf ye chalega
```

Code roz badalta hai, dependencies kabhi-kabhi. Isliye dependencies ki layer pehle, code ki baad mein.

---

## Rule 2: `turbo prune --docker`, monorepo ka sabse zaroori trick

Normal repo mein Rule 1 aasaan hai: `COPY package.json pnpm-lock.yaml ./`. Lekin monorepo mein `package.json` files **har folder mein** hain, aur lockfile mein **saari apps** ki dependencies hain. Do problems:

1. Web mein ek nayi library add ki → lockfile badla → realtime ki image ka install bhi dobara chala. Jabki realtime ko kuch nahi badla tha.
2. Saare `package.json` dhoondh-dhoondh ke copy karna haath se mushkil hai.

`turbo prune @repo/realtime --docker` dono solve karta hai. Ye asli output hai:

```
out/
├── json/                            ← sirf manifests
│   ├── package.json
│   ├── pnpm-lock.yaml               ← PRUNED: sirf realtime ki dependency tree
│   ├── pnpm-workspace.yaml          ← catalog bhi saath aata hai
│   ├── apps/realtime/package.json
│   └── packages/
│       ├── contracts/package.json
│       ├── eslint-config/package.json
│       └── typescript-config/package.json
└── full/                            ← upar wale packages ka poora source + turbo.json
```

Dhyan do: `apps/web`, `apps/worker`, `packages/db`, kuch nahi aaya. Lockfile bhi sirf realtime ke hisse ka hai. Ab web mein kuch bhi add karo, realtime ka `out/json` **byte-by-byte same** rehta hai.

### Asli jaadu: content-based cache

`pruner` stage mein `COPY . .` hai, to koi bhi file badli to pruner dobara chalega. Phir bhi `deps` ka cache kaise bachta hai?

Kyunki BuildKit `COPY --from=pruner /app/out/json/ .` ko **files ke content** se pehchaanta hai, stage ke dobara chalne se nahi. Pruner ne dobara chal ke bhi bilkul same `out/json` banaya → `deps` ki layer cache hit → install skip. Sirf `builder` dobara chalta hai.

---

## Rule 3: pnpm store ke liye cache mount

```dockerfile
RUN --mount=type=cache,id=pnpm-store,target=/pnpm/store \
    pnpm install --frozen-lockfile --store-dir=/pnpm/store
```

`--mount=type=cache` ek folder deta hai jo **builds ke beech bacha rehta hai**, lekin image mein nahi jaata. pnpm wahan downloaded packages rakhta hai. Agli baar lockfile badla bhi, to sirf naye packages download honge, baaki store se.

GitHub Actions mein har run ek fresh machine pe hota hai, to wahan ye cache nahi bachta. Wahan hum **layer cache** GitHub ke cache mein save karte hain (`cache-to: type=gha`, chapter 05). Dono milke local aur CI dono jagah build tez rakhte hain.

---

## Rule 4: production mein sirf production ki dependencies, aur ek trap

```dockerfile
RUN ... pnpm install --frozen-lockfile --prod --filter=@repo/realtime ...
```

### Trap: sirf `--prod` kaafi nahi hai

Pruned workspace mein `@repo/eslint-config` bhi hai, kyunki realtime use devDependency ki tarah list karta hai. Aur eslint-config ki apni `dependencies` hain: `eslint-config-next`, `typescript-eslint`, `globals`... Kyunki woh dusron ko lint rules deta hai.

`pnpm install --prod` **har workspace package** ki production dependencies install karta hai, eslint-config ki bhi. Humne dono tareeke test kiye:

| Command                                       | Packages            | Size   |
| --------------------------------------------- | ------------------- | ------ |
| `pnpm install --prod`                         | **321**             | 105 MB |
| `pnpm install --prod --filter=@repo/realtime` | **2** (`ws`, `zod`) | ~9 MB  |

Bina `--filter` ke production image mein ESLint aur Next.js ke lint plugins ghus jaate. `--filter=@repo/realtime` bolta hai: "sirf realtime ki production dependencies". Yahi wajah hai ki internal packages devDependencies mein hain ([01-monorepo/05](../01-monorepo/05-internal-packages.md)). Unka code bundle mein hai, runtime pe chahiye hi nahi.

---

## Rule 5: Next.js standalone output

```ts
// apps/web/next.config.ts
const nextConfig: NextConfig = {
  output: "standalone",
  outputFileTracingRoot: path.join(__dirname, "../.."),
  // ...
};
```

- **`output: "standalone"`**: build ke time Next.js har page ke imports trace karta hai ("file tracing") aur `.next/standalone/` mein sirf zaroori files copy karta hai: ek chhota `server.js` aur sirf use hone wale `node_modules`.
- **`outputFileTracingRoot`**: monorepo mein zaroori. By default Next sirf `apps/web` ke andar dekhta hai. Humara code `packages/contracts` aur root `node_modules` se bhi aata hai, isliye tracing ka root repo ka root rakha (`../..`). Isi wajah se standalone mein path `apps/web/server.js` banta hai, aur CMD mein bhi wahi likha hai.
- `.next/static` aur `public/` standalone mein **nahi** aate (Next maanta hai ki inhe CDN serve karega). Isliye Dockerfile mein alag se copy kiye.
- **`HOSTNAME=0.0.0.0`**: Next.js ka `server.js` `HOSTNAME` env var wale address pe sunta hai. Docker har container mein `HOSTNAME` apne aap container ki ID set kar deta hai, to Next sirf us naam wale network interface pe sunta, aur `127.0.0.1` pe nahi. Humara `HEALTHCHECK` `127.0.0.1` pe connect karta hai, to woh fail ho jaata. `0.0.0.0` = saare interfaces pe suno.
- **`--chown=node:node`**: Next runtime pe `.next/cache` mein likhta hai (jaise image optimization). `node` user ke paas likhne ki permission chahiye. Baaki images mein chown nahi kiya, kyunki wahan app sirf padhti hai.

---

## Rule 6: base image soch ke chuno

| Option                        | Size                              | Kab                                 |
| ----------------------------- | --------------------------------- | ----------------------------------- |
| `node:24`                     | bahut bada (Debian + build tools) | Kabhi nahi, production ke liye      |
| `node:24-slim`                | medium (Debian, glibc)            | Jab koi native library glibc maange |
| **`node:24-alpine`** (humara) | chhota (musl libc)                | Default choice                      |
| distroless                    | sabse chhota, shell bhi nahi      | Advanced. Debug karna mushkil       |

Alpine `glibc` ki jagah `musl` use karta hai. 99% packages ko farak nahi padta. Agar kabhi koi native module alpine pe crash kare, to `-slim` pe switch karo.

**Version pin karo:** `ARG NODE_VERSION=24.21.0`, sirf `node:24` nahi. Warna aaj ki build aur kal ki build alag Node version pe ho sakti hai. Node upgrade karte waqt teen jagah badalna: `.nvmrc` aur charon Dockerfiles ka `NODE_VERSION`.

---

## Rule 7: security

### Root se mat chalao

```dockerfile
USER node
```

Node ki official image mein `node` naam ka ek normal user pehle se hai. By default containers **root** se chalte hain. Agar kabhi app mein security bug mila aur attacker andar aa gaya, to root user pe woh bahut kuch kar sakta hai. `node` user ke paas bahut kam permissions hain. Humne verify kiya: teeno app containers mein `id -un` ka jawab `node` hai.

### Secrets kabhi image mein nahi

- `.dockerignore` mein `.env` hai, to woh build context mein jaati hi nahi.
- Dockerfile mein `ENV PASSWORD=...` kabhi mat likhna. Image layers mein hamesha ke liye reh jaata hai, aur image registry pe hai.
- Passwords **runtime pe** aate hain: VM ki `.env` se, compose ke through (chapter 04).

### `NEXT_PUBLIC_` wali gotcha

Next.js mein `NEXT_PUBLIC_` se shuru hone wale variables **build ke time JavaScript mein bake** ho jaate hain aur browser tak jaate hain. Isliye:

- Inme kabhi secret mat daalna.
- Inko badalne ke liye image **dobara build** karni padti hai. Container ki env badalne se kuch nahi hoga.

---

## Rule 8: container theek se band ho (signals)

Deploy ke waqt Docker purane container ko `SIGTERM` signal bhejta hai: "band ho jao". 10 second mein band nahi hua to `SIGKILL`, yaani zabardasti maar deta hai. Zabardasti band hone ka matlab: aadhe-adhure kaam, toote connections.

### 1. CMD hamesha exec form mein

```dockerfile
CMD ["node", "apps/realtime/dist/index.js"]     # exec form: node khud PID 1, signal seedha milta hai
CMD node apps/realtime/dist/index.js            # shell form: /bin/sh beech mein, SIGTERM aage nahi bhejta
```

### 2. App signal sune

```ts
// apps/realtime/src/index.ts
async function shutdown(signal: NodeJS.Signals) {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(`${signal} received, closing connections`);
  await realtime.close(); // WebSockets ko "1001 going away" ke saath band karta hai
  process.exit(0);
}
process.on("SIGTERM", (signal) => void shutdown(signal));
```

Worker isi tarah RabbitMQ connection theek se band karta hai. Jab tum RabbitMQ consumers likhoge, to yahi jagah hai jahan "abhi chal rahe message ko khatam karo, phir band ho" wala logic aayega. Humne test kiya, aur containers stop karne pe logs mein ye aaya:

```
realtime-1  | SIGTERM received, closing connections
worker-1    | SIGTERM received, closing RabbitMQ connection
```

### 3. `init: true` (compose mein)

Container mein jo process PID 1 hota hai uski kuch special zimmedariyan hain (jaise zombie processes saaf karna), jo Node nahi karta. `init: true` ek chhota init process (`tini`) PID 1 pe rakh deta hai, jo signals aage bhejta hai aur safai karta hai.

### 4. HEALTHCHECK

```dockerfile
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD wget -qO- http://127.0.0.1:4000/health > /dev/null || exit 1
```

Docker har 30 second `/health` check karta hai. 3 baar fail hua to container "unhealthy". Deploy script (`docker compose up --wait`) isi ka intezaar karti hai. Naya version healthy nahi hua to deploy fail dikhega. Alpine mein `wget` pehle se hota hai (busybox), alag se install karne ki zaroorat nahi.

### 5. `--enable-source-maps`

Production mein error aaya to stack trace `dist/index.js:1:4523` jaisi line nahi, balki asli `src/server.ts:57` dikhayega. `.map` files isi liye bundle ke saath copy hoti hain.

---

## Rule 9: ek image, har jagah (config runtime pe)

Image **ek baar** build hoti hai, aur wahi image har jagah chalti hai. Jo cheez environment ke hisaab se badalti hai (passwords, URLs), woh image mein nahi, **runtime pe env variables** se aati hai:

```yaml
# deploy/compose.prod.yml
worker:
  environment:
    RABBITMQ_URL: amqp://${RABBITMQ_USER:?}:${RABBITMQ_PASSWORD:?}@rabbitmq:5672
```

Isko "12-factor app" ka config rule kehte hain. (Exception: upar wala `NEXT_PUBLIC_` case.)

---

## Naapna seekho

| Command                             | Kya batata hai                                        |
| ----------------------------------- | ----------------------------------------------------- |
| `docker images`                     | Har image ka total size                               |
| `docker history <image>`            | Har layer kitni badi hai, kis instruction se bani     |
| `docker build --progress=plain ...` | Poora build log: kaunsa step cache se aaya (`CACHED`) |
| `docker build --target deps ...`    | Beech ki koi stage alag se banao aur dekho            |

---

## Checklist: koi bhi naya Dockerfile likhte waqt

- [ ] Multi-stage: build tools final image mein nahi
- [ ] Dependencies ki layer source se pehle
- [ ] Monorepo mein `turbo prune --docker`
- [ ] Production install mein `--prod --filter=<app>`
- [ ] Base image ka version pinned
- [ ] `USER node` (non-root)
- [ ] `.dockerignore` mein `node_modules` aur `.env`
- [ ] `CMD` exec form mein, app `SIGTERM` handle kare
- [ ] `HEALTHCHECK` ho
- [ ] Koi secret Dockerfile ya image mein nahi

---

## Khud karke dekho

1. Cache ka asar dekho. Realtime image do baar build karo:

```bash
docker build --progress=plain -f apps/realtime/Dockerfile -t sw-realtime:local . 2>&1 | grep -c CACHED
```

Dusri baar lagbhag har step `CACHED` hoga.

2. Ab `apps/realtime/src/server.ts` mein koi comment add karke dobara build karo. `deps` aur `prod-deps` `CACHED` rahenge. Sirf `builder` aur `runner` ka thoda hissa dobara chalega. Ye Rule 1 aur 2 ka asar hai. Comment hata dena.
