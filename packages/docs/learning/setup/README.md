# Setup Guide: Monorepo aur Docker ko samjho

Ye folder tumhare liye hai. Isme likha hai ki project ka setup **kaise** bana, **kyun** aise bana, aur tum isme roz kaam kaise karoge. Har cheez isi repo ke asli code se samjhayi gayi hai, taaki padhte-padhte file khol ke dekh sako.

> Yeh notes pehle local `docs/` folder mein the (gitignored). Ab yeh `packages/docs/learning/` mein hain, to GitHub pe bhi hain. Repo ke root mein `README.md` hai (English mein, chhota sa quick start).

---

## Padhne ka order

Do folder hain. Pehle **01** poora padho, phir **02**. Har chapter pichhle wale pe build karta hai.

### [01-monorepo](01-monorepo/README.md): code kaise organise hai

| #   | Chapter                                                                         | Kya seekhoge                                              |
| --- | ------------------------------------------------------------------------------- | --------------------------------------------------------- |
| 01  | [Monorepo kya hai](01-monorepo/01-monorepo-kya-hai.md)                          | Polyrepo vs monorepo, humne monorepo kyun chuna           |
| 02  | [Repo ka tour](01-monorepo/02-repo-ka-tour.md)                                  | Har folder aur file ka kaam                               |
| 03  | [pnpm workspaces](01-monorepo/03-pnpm-workspaces.md)                            | Packages ek dusre ko kaise use karte hain, catalog        |
| 04  | [Turborepo](01-monorepo/04-turborepo.md)                                        | Tasks kis order mein chalte hain, caching kaise hoti hai  |
| 05  | [Internal packages](01-monorepo/05-internal-packages.md)                        | `contracts` aur `db` jaise shared packages, bundling      |
| 06  | [TypeScript, lint, test, format](01-monorepo/06-typescript-lint-test-format.md) | Tooling configs aur unke peeche ki soch                   |
| 07  | [Roz ka kaam](01-monorepo/07-roz-ka-kaam.md)                                    | Daily commands, naya package banana, problems ka solution |

### [02-docker](02-docker/README.md): app ko ship kaise karte hain

| #   | Chapter                                                                | Kya seekhoge                                         |
| --- | ---------------------------------------------------------------------- | ---------------------------------------------------- |
| 01  | [Docker basics](02-docker/01-docker-basics.md)                         | Image, container, layer, compose                     |
| 02  | [Multi-stage builds](02-docker/02-multi-stage-builds.md)               | Ek Dockerfile mein kai stages, aur image chhoti kyun |
| 03  | [Optimisation deep dive](02-docker/03-optimisation-deep-dive.md)       | Caching, `turbo prune`, security, signals            |
| 04  | [Production stack](02-docker/04-production-stack.md)                   | VM pe kya chalta hai: Compose, Caddy, deploy script  |
| 05  | [CI/CD with GitHub Actions](02-docker/05-ci-cd-github-actions.md)      | Har push pe check, build, deploy kaise hota hai      |
| 06  | [VM setup aur pehla deploy](02-docker/06-vm-setup-aur-pehla-deploy.md) | Step-by-step: khaali VM se live app tak              |

---

## 5 minute mein project chalao

```bash
pnpm install            # saari dependencies
cp .env.example .env    # local settings (ye file tumhare laptop pe already bani hui hai)
pnpm infra:up           # Docker mein Postgres + RabbitMQ
pnpm db:migrate         # database migrations
pnpm dev                # web, realtime, worker ek saath
```

| Kya             | Kahan                                                  |
| --------------- | ------------------------------------------------------ |
| Website         | http://localhost:3000                                  |
| Web health      | http://localhost:3000/api/health                       |
| Realtime health | http://localhost:4100/health (tumhari machine pe 4100) |
| Worker health   | http://localhost:4001/health                           |
| RabbitMQ panel  | http://localhost:15672 (user `app`, password `app`)    |

> **Tumhari machine pe realtime 4100 pe kyun?** Port 4000 tumhare doosre project ka Docker container `shopchat-gateway-dev` le raha hai. Isliye tumhari `.env` mein `PORT=4100` likha hai. Puri kahani [chapter 07](01-monorepo/07-roz-ka-kaam.md#port-already-in-use) mein hai.

---

## Ek line mein poora flow

```
code likho → pnpm check → git push → CI (lint, test, build) → 4 Docker images → GHCR → VM pe deploy.sh → live
```

Is flow ka har dabba in chapters mein khol ke samjhaya hai.
