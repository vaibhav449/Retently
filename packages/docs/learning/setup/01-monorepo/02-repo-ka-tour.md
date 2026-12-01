# 02: Repo ka tour

Pehle poora naksha dekh lo, phir har hissa samjhenge.

```
notes/
├── apps/                          ← jo programs deploy hote hain
│   ├── web/                       Next.js website
│   │   ├── app/
│   │   │   ├── api/health/route.ts    GET /api/health
│   │   │   ├── layout.tsx             har page ka bahari dhaancha
│   │   │   ├── page.tsx               home page
│   │   │   └── globals.css            Tailwind
│   │   ├── public/robots.txt          search engines ko "abhi index mat karo"
│   │   ├── next.config.ts             standalone output, Tailwind loader
│   │   └── Dockerfile
│   ├── realtime/                  WebSocket server
│   │   ├── src/index.ts               start + band karne ka tareeka (shutdown)
│   │   ├── src/server.ts              /health aur /events
│   │   ├── src/env.ts                 environment variables check
│   │   ├── src/server.test.ts         tests
│   │   ├── tsup.config.ts             TypeScript → dist/index.js
│   │   └── Dockerfile
│   └── worker/                    RabbitMQ worker
│       ├── src/index.ts
│       ├── src/rabbitmq.ts            retry ke saath connect
│       ├── src/env.ts
│       └── Dockerfile
├── packages/                      ← shared code aur config (khud deploy nahi hote)
│   ├── contracts/                 Zod schemas: HealthResponse, WsEnvelope
│   ├── db/                        Drizzle client, migrations, migration runner (+ Dockerfile)
│   ├── eslint-config/             shared lint rules
│   └── typescript-config/         shared tsconfig presets
├── deploy/                        ← VM pe kya chalega
│   ├── compose.prod.yml           production ka poora stack
│   ├── Caddyfile                  reverse proxy + HTTPS
│   ├── deploy.sh                  VM pe deploy karne wali script
│   ├── setup-vm.sh                naye VM ka one-time setup
│   └── .env.example               VM ki .env ka template
├── .github/workflows/
│   ├── ci.yml                     har PR pe checks
│   └── deploy.yml                 main pe push → build → deploy
├── docs/                          (local notes; shared docs ab packages/docs mein hain)
├── docker-compose.yml             local Postgres + RabbitMQ
├── package.json                   root scripts
├── pnpm-workspace.yaml            workspace + versions ka catalog
├── pnpm-lock.yaml                 exact versions (auto-generated, kabhi haath se edit mat karna)
└── turbo.json                     tasks ka pipeline
```

---

## `apps/` vs `packages/`: sabse zaroori rule

|                        | `apps/`                            | `packages/`                                     |
| ---------------------- | ---------------------------------- | ----------------------------------------------- |
| Kya hai                | Chalne wale programs               | Library (shared code ya config)                 |
| Deploy hota hai?       | Haan, har app ki apni Docker image | Nahi (sirf `db` ka ek chhota migration job hai) |
| Kaun import karta hai? | Koi nahi                           | Apps, aur kabhi-kabhi doosre packages           |

**Rule: dependency hamesha `apps → packages` ki taraf jaati hai.** Package kabhi kisi app ko import nahi karta. Agar `contracts` ne `realtime` ka code import kiya, to circle ban jaayega aur sab ulajh jaayega.

### Kaun kisko use karta hai (dependency graph)

```
              @repo/typescript-config    @repo/eslint-config
                        ▲                        ▲
                        └──── sab packages aur apps (dev tools) ────┘

   @repo/web ──────┐
   @repo/realtime ─┼──▶ @repo/contracts ──▶ zod
   @repo/worker ───┘

   @repo/db ──▶ drizzle-orm, postgres
```

- `web` health route mein `HealthResponse` **type** use karta hai.
- `realtime` `wsEnvelopeSchema` se har aane wala message **runtime pe check** karta hai.
- `worker` bhi `HealthResponse` type use karta hai.
- `db` abhi kisi app se juda nahi hai. Jab tables banengi, tab apps isko use karengi.

---

## Root ki files: har ek ka kaam

| File                  | Kaam                                                                                               |
| --------------------- | -------------------------------------------------------------------------------------------------- |
| `package.json`        | Root scripts (`dev`, `build`, `check`...). `packageManager: pnpm@10.19.0` sabko same pnpm deta hai |
| `pnpm-workspace.yaml` | Kaunse folders packages hain, versions ka catalog, aur install scripts ki policy                   |
| `pnpm-lock.yaml`      | Har dependency ka exact version + hash. CI isi se install karta hai                                |
| `turbo.json`          | Tasks: `build`, `lint`, `typecheck`, `test`, `dev`                                                 |
| `.nvmrc`              | Node version `24.21.0`. CI aur Docker dono yahi version use karte hain                             |
| `.gitignore`          | `docs/`, `node_modules`, build output aur `.env` ko git se bahar rakhta hai                        |
| `.gitattributes`      | `* text=auto eol=lf`: Windows pe bhi files LF line endings ke saath save hongi                     |
| `.editorconfig`       | Editor ko batata hai: 2 spaces, LF, UTF-8                                                          |
| `prettier.config.mjs` | Formatting rules (`printWidth: 100`)                                                               |
| `.prettierignore`     | Prettier kin files ko na chhede (lockfile, drizzle ki generated files)                             |
| `.dockerignore`       | Docker build mein kya **nahi** bhejna (`node_modules`, `.env`...)                                  |
| `.env.example`        | Local `.env` ka template. Asli `.env` gitignored hai                                               |
| `docker-compose.yml`  | Local development ke liye Postgres aur RabbitMQ                                                    |
| `README.md`           | Anurag ya kisi naye developer ke liye quick start                                                  |

> **`.gitattributes` itna zaroori kyun?** Windows pe editor line ke end mein `\r\n` (CRLF) likhta hai, Linux sirf `\n` (LF). Agar `deploy/deploy.sh` CRLF ke saath VM pe pahunchi, to Linux usko `#!/usr/bin/env sh\r` padhega aur `not found` jaisa ajeeb error dega. Ye ek line poore repo ko is bug se bachati hai.

---

## Har app/package ke andar common files

| File                | Kahan                             | Kaam                                       |
| ------------------- | --------------------------------- | ------------------------------------------ |
| `package.json`      | Sab mein                          | Naam (`@repo/...`), scripts, dependencies  |
| `tsconfig.json`     | Sab mein                          | Shared preset ko extend karta hai          |
| `eslint.config.mjs` | Sab mein                          | Shared lint config import karta hai        |
| `tsup.config.ts`    | `realtime`, `worker`, `db`        | TypeScript ko ek JS file mein bundle karna |
| `Dockerfile`        | `web`, `realtime`, `worker`, `db` | Production image banana                    |
| `*.test.ts`         | Code ke bagal mein                | Vitest tests                               |

---

## Ports ki list

| Service            | Port                                     | Kaun use karta hai  |
| ------------------ | ---------------------------------------- | ------------------- |
| web                | 3000                                     | browser             |
| realtime           | 4000 (tumhare laptop pe 4100, `.env` se) | browser (WebSocket) |
| worker health      | 4001                                     | Docker health check |
| Postgres           | 5432                                     | apps, migrations    |
| RabbitMQ           | 5672                                     | worker              |
| RabbitMQ dashboard | 15672                                    | tum, browser se     |

---

## Khud karke dekho

```bash
# Workspace ke saare packages ki list
pnpm ls -r --depth -1
```

Output mein 8 naam aayenge: root (`study-workspace`) aur 7 `@repo/*` packages. pnpm ne ye list `pnpm-workspace.yaml` padh ke banayi hai. Agla chapter wahi file samjhata hai.
