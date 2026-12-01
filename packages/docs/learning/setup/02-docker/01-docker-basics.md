# 01: Docker basics

## Docker kyun?

Classic problem: "mere laptop pe to chal raha tha!" Tumhare laptop pe Windows hai, Node 24.21 hai, kuch tools installed hain. Server pe Ubuntu hai, shayad koi aur Node version, aur woh tools nahi. Code wahi, result alag.

Docker ka jawab: app ko **uske poore environment ke saath** ek dabbe mein pack kar do: OS ki zaroori files, Node ka exact version, dependencies aur code. Ye dabba laptop, CI aur VM, har jagah **bilkul same** chalta hai.

### Container vs Virtual Machine

```
Virtual Machine                     Container
┌─────────────────┐                 ┌─────────┐ ┌─────────┐
│ App             │                 │ App     │ │ App     │
│ Poora Guest OS  │  ← bhaari       │ Libs    │ │ Libs    │  ← halka
├─────────────────┤                 ├─────────┴─┴─────────┤
│ Hypervisor      │                 │ Docker (host ka kernel share) │
└─────────────────┘                 └─────────────────────┘
```

VM poora operating system chalata hai (GBs, minutes mein boot). Container host ka kernel share karta hai aur sirf app ki zaroori files rakhta hai (MBs, second mein start). Isliye ek VM pe hum 7 containers aaram se chala lete hain.

---

## Paanch zaroori shabd

| Shabd         | Simple matlab                                                 | Humare repo mein example                     |
| ------------- | ------------------------------------------------------------- | -------------------------------------------- |
| **Image**     | Packed dabba, read-only. Recipe se bana khaana, box mein band | `ghcr.io/<owner>/<repo>-realtime:<git-sha>`  |
| **Container** | Image ka chalta hua roop. Ek image se kai containers          | VM pe `study-workspace-realtime-1`           |
| **Layer**     | Image ki ek parat. Har Dockerfile instruction ek layer        | `COPY ... dist` wali layer sirf 41 kB ki hai |
| **Registry**  | Images ki dukaan (upload/download)                            | GitHub Container Registry (GHCR)             |
| **Tag**       | Image ka version label                                        | `:latest`, `:3f9a1c7...` (git commit SHA)    |

Do aur, jo compose mein aayenge:

| Shabd       | Matlab                                                                 | Example                                                 |
| ----------- | ---------------------------------------------------------------------- | ------------------------------------------------------- |
| **Volume**  | Container ke bahar data rakhna, taaki container hatne pe data na jaaye | `pgdata`: Postgres ka saara data                        |
| **Network** | Containers ek dusre se naam se baat karte hain                         | worker `rabbitmq:5672` se connect karta hai, IP se nahi |

---

## Dockerfile: image banane ki recipe

Humare Dockerfiles mein ye instructions use hue hain:

| Instruction   | Kaam                                     | Humara example                                                        |
| ------------- | ---------------------------------------- | --------------------------------------------------------------------- |
| `FROM`        | Kis base image se shuru karna hai        | `FROM node:${NODE_VERSION}-alpine AS base`                            |
| `ARG`         | Build ke time ka variable                | `ARG NODE_VERSION=24.21.0`                                            |
| `ENV`         | Container ke andar environment variable  | `ENV NODE_ENV=production`                                             |
| `WORKDIR`     | Andar ka current folder (`cd`)           | `WORKDIR /app`                                                        |
| `COPY`        | Files andar copy karna                   | `COPY --from=builder /app/apps/realtime/dist ./apps/realtime/dist`    |
| `RUN`         | Build ke time command chalana            | `RUN pnpm turbo run build --filter=@repo/realtime`                    |
| `USER`        | Kis user se app chalegi                  | `USER node` (root nahi!)                                              |
| `EXPOSE`      | Documentation: app kis port pe sunti hai | `EXPOSE 4000`                                                         |
| `HEALTHCHECK` | Docker kaise jaane ki app theek hai      | `wget -qO- http://127.0.0.1:4000/health`                              |
| `CMD`         | Container start hone pe kya chale        | `CMD ["node", "--enable-source-maps", "apps/realtime/dist/index.js"]` |

> `RUN` build ke time chalta hai (image banate waqt). `CMD` run ke time chalta hai (container start hote waqt). Ye fark yaad rakhna.

---

## Layers aur cache: basic idea

Har instruction ek layer banata hai. Docker har layer ko cache karta hai. Agli build mein agar instruction aur uski input files same hain, to Docker layer dobara nahi banata, cache se utha leta hai.

**Lekin:** agar koi layer badli, to **uske baad ki saari layers** dobara banti hain. Isliye instructions ka order bahut maayne rakhta hai. Isko [chapter 03](03-optimisation-deep-dive.md) mein detail mein dekhenge.

---

## Build context aur `.dockerignore`

```bash
docker build -f apps/realtime/Dockerfile -t realtime .
#                                                    ^ ye dot = build context
```

Aakhri `.` **build context** hai: woh folder jo Docker ko bheja jaata hai. Humara context **repo ka root** hai, `apps/realtime` nahi. Kyun? Kyunki realtime ko `packages/contracts`, root ka `package.json`, lockfile, sab chahiye.

Lekin poora root bhejna bhaari aur khatarnak hai. `.dockerignore` batata hai kya **nahi** bhejna:

```
**/node_modules     ← Windows wale node_modules mein Windows ke binaries hain. Linux image mein ye toot jaayenge
**/.next            ← build output image ke andar dobara banta hai
**/dist
**/.turbo
.git                ← history ki zaroorat nahi
docs
deploy
**/.env             ← SECRETS kabhi image mein nahi jaane chahiye
**/.env.*
!**/.env.example    ← (! = ye allowed hai)
```

`.env` wali line sabse zaroori hai. Image registry pe upload hoti hai. Agar `.env` andar chali gayi, to tumhare passwords bhi upload ho gaye.

---

## Docker Compose: kai containers ek saath

Ek-ek container `docker run` se chalana thakane wala kaam hai. Compose ek YAML file mein saare containers, unke ports, volumes aur settings likhne deta hai.

### Humara dev compose: `docker-compose.yml`

```yaml
name: study-workspace-dev

services:
  postgres:
    image: pgvector/pgvector:pg18
    environment:
      POSTGRES_USER: app
      POSTGRES_PASSWORD: app
      POSTGRES_DB: app
    ports:
      - "127.0.0.1:5432:5432"
    volumes:
      - pgdata:/var/lib/postgresql
    healthcheck:
      test: ["CMD-SHELL", "pg_isready -U app -d app"]
      interval: 5s
      timeout: 5s
      retries: 10

  rabbitmq:
    image: rabbitmq:4-management-alpine
    hostname: rabbitmq
    # ...
```

Line by line:

- **`image: pgvector/pgvector:pg18`**: Postgres 18 jisme `pgvector` extension pehle se hai (embeddings ke liye, build plan Phase 2).
- **`ports: "127.0.0.1:5432:5432"`**: format `host_ip:host_port:container_port`. `127.0.0.1` ka matlab: sirf tumhara laptop connect kar sake. Agar sirf `"5432:5432"` likhte, to tumhare Wi-Fi network pe koi bhi tumhare database pe dastak de sakta tha.
- **`volumes: pgdata:/var/lib/postgresql`**: data ek named volume mein. Container delete karo, data bacha rahega. (Postgres 18 ki image ka data path `/var/lib/postgresql` hai. Purane versions mein `/var/lib/postgresql/data` hota tha. Galat path diya to data volume mein jaayega hi nahi.)
- **`healthcheck`**: Docker har 5 second `pg_isready` chalata hai. Jab tak ye pass nahi hota, container "healthy" nahi maana jaata.
- **`hostname: rabbitmq`** (RabbitMQ pe): RabbitMQ apna data hostname ke naam se rakhta hai. Hostname fixed nahi hoga to container dobara banne pe naya naam milega, aur purani queues "gayab" lagengi.

`pnpm infra:up` asal mein ye chalata hai:

```bash
docker compose up -d --wait
#                 │    └─ tab tak ruko jab tak sab healthy na ho jaayein
#                 └─ background mein (detached)
```

---

## Commands cheat sheet

| Command                                    | Kaam                                                 |
| ------------------------------------------ | ---------------------------------------------------- |
| `docker compose up -d --wait`              | Sab start, healthy hone tak ruko                     |
| `docker compose ps`                        | Kaun chal raha hai, health status                    |
| `docker compose logs -f rabbitmq`          | Live logs                                            |
| `docker compose exec postgres sh`          | Container ke andar shell                             |
| `docker compose down`                      | Band karo (data bacha rahega)                        |
| `docker compose down -v`                   | Band karo **aur volumes delete** (data gaya!)        |
| `docker build -f <Dockerfile> -t <naam> .` | Image banao                                          |
| `docker images`                            | Local images aur unka size                           |
| `docker run --rm -p 4100:4000 <image>`     | Image chalao (`--rm` = band hone pe container hatao) |
| `docker ps`                                | Saare chalte containers (kisi bhi project ke)        |
| `docker system df`                         | Docker kitni disk le raha hai                        |

---

## Khud karke dekho

1. Database mein pgvector check karo:

```bash
docker compose exec postgres psql -U app -d app -c "select extname, extversion from pg_extension"
```

`vector | 0.8.7` dikhega. Ye `pnpm db:migrate` ne `packages/db/drizzle/0000_enable_pgvector.sql` chala ke enable kiya tha.

2. RabbitMQ dashboard kholo (http://localhost:15672, `app`/`app`). Connections tab kholo, phir doosre terminal mein `pnpm --filter @repo/worker dev` chalao. Worker ka connection dashboard mein dikh jaayega.
3. `docker ps` chalao. Tumhare doosre projects ke containers (`shopchat-gateway-dev`, `basic-chat-web-1`) bhi dikhenge. Inhi ki wajah se ports 4000 aur 8080 busy hain.
