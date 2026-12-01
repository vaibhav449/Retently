# 07: Roz ka kaam

## Pehli baar setup (Windows)

Tumhare laptop pe ye sab ho chuka hai. Ye list Anurag ya naye laptop ke liye hai.

1. **Node 24** install karo (nodejs.org se, ya `nvm-windows` se taaki versions badal sako).
2. **pnpm:** `npm install -g pnpm@10`
3. **Docker Desktop:** install karo. Windows pe isko **WSL 2** chahiye. Docker Desktop install ke waqt khud poochta hai.
4. Repo clone karke:

```bash
pnpm install
cp .env.example .env
pnpm infra:up
pnpm db:migrate
pnpm dev
```

---

## Roz ka flow

```bash
pnpm infra:up      # Postgres + RabbitMQ (agar band hain). Ek baar chal gaye to chalte rehte hain
pnpm dev           # web + realtime + worker, file save pe auto-restart
```

- Website: http://localhost:3000
- Realtime health: http://localhost:4100/health (tumhare laptop pe)
- RabbitMQ panel: http://localhost:15672 (`app` / `app`). RabbitMQ seekhte waqt yahan queues aur messages live dikhenge.

Kaam khatam? `Ctrl+C` se `pnpm dev` band karo. Docker wale chalte reh sakte hain, ya `pnpm infra:down`.

---

## Dependencies ke saath kaam

| Kaam                           | Command                                                                               |
| ------------------------------ | ------------------------------------------------------------------------------------- |
| Ek package mein library add    | `pnpm --filter @repo/worker add pino`                                                 |
| Dev tool add                   | `pnpm --filter @repo/worker add -D @types/something`                                  |
| Hatao                          | `pnpm --filter @repo/worker remove pino`                                              |
| Kai packages mein same library | Catalog mein version likho, har `package.json` mein `"catalog:"`, phir `pnpm install` |
| Version upgrade (shared)       | `pnpm-workspace.yaml` ke catalog mein version badlo, phir `pnpm install`              |

Har dependency change ke baad **`pnpm-lock.yaml` commit karna mat bhoolna.**

---

## Push se pehle: `pnpm check`

```bash
pnpm check
```

Ye wahi checks chalata hai jo CI chalayega: lint, typecheck, test aur format check. Yahan green hai to CI bhi lagbhag pakka green hoga. Format ki galti ho to `pnpm format` chalao.

---

## Git flow (team ke saath)

```bash
git switch -c feature/rabbitmq-ingest      # naya branch
# ... kaam ...
pnpm check
git add -A && git commit -m "Add ingest consumer"
git push -u origin feature/rabbitmq-ingest
# GitHub pe PR kholo → CI chalega → Anurag review kare → merge
```

`main` mein merge hote hi deploy pipeline chal jaati hai aur VM pe naya version aa jaata hai ([02-docker/05](../02-docker/05-ci-cd-github-actions.md)).

> **Abhi ek baat dhyan rakho:** repo abhi `git init` se bana hai aur branch ka naam `master` hai. Workflows `main` pe chalte hain. Pehla commit karne se pehle: `git branch -M main`.

---

## Problems aur unke solution

### Port already in use

**Ye tumhare laptop pe asli mein hua.** Realtime start hua aur ye error aaya:

```
Port 4000 is already in use. Stop the other process or set PORT to a free port.
```

Matlab port 4000 pe pehle se koi aur sun raha hai. Tumhare laptop pe woh tumhare doosre project ka Docker container nikla:

```
$ docker ps --format "table {{.Names}}\t{{.Ports}}"
NAMES                  PORTS
shopchat-gateway-dev   0.0.0.0:4000->4000/tcp
basic-chat-web-1       0.0.0.0:8080->80/tcp
```

Do solution:

1. Woh container band karo (`docker stop shopchat-gateway-dev`), **ya**
2. Realtime ko doosra port do: `.env` mein `PORT=4100`. Tumhari `.env` mein yahi kiya gaya hai.

Ye saaf message isliye aata hai kyunki `apps/realtime/src/index.ts` mein server ka `"error"` event handle kiya hai. Pehle yahan lamba stack trace aata tha.

Port kaun le raha hai, kaise dhoondhein:

- Pehle `docker ps` dekho. Docker ke published ports Windows ke `netstat` mein seedhe us app ke naam se nahi dikhte, isliye yahan `netstat` se kuch pata nahi chala tha.
- Docker mein nahi mila to: `netstat -ano | findstr :4000` (last column process ID hai, Task Manager mein dhoondh lo).

Production mein ye problem nahi hoti, kyunki wahan har container ka apna alag network hota hai.

### Aur common problems

| Problem                                            | Wajah                                                   | Solution                                                                                            |
| -------------------------------------------------- | ------------------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| `Cannot find module '@repo/xyz'`                   | Package ki dependency add nahi ki, ya install nahi kiya | `pnpm --filter <app> add -D @repo/xyz@workspace:*`                                                  |
| CI mein `ERR_PNPM_OUTDATED_LOCKFILE`               | `package.json` badla, lockfile commit nahi ki           | `pnpm install`, phir `pnpm-lock.yaml` commit                                                        |
| CI mein format check fail                          | Prettier nahi chalaya                                   | `pnpm format`, phir commit                                                                          |
| `Cannot connect to the Docker daemon`              | Docker Desktop band hai                                 | Docker Desktop kholo                                                                                |
| Worker: `RabbitMQ not reachable (attempt 1/10)...` | RabbitMQ abhi start ho raha hai ya band hai             | `pnpm infra:up`. Worker khud 10 baar retry karta hai                                                |
| `DATABASE_URL is not set`                          | `.env` nahi hai                                         | `cp .env.example .env`                                                                              |
| Ajeeb purana result aa raha hai                    | Turbo cache                                             | `pnpm turbo run <task> --force`                                                                     |
| Local database saaf karna hai                      | Purana data                                             | `docker compose down -v` (**saara local data delete!**), phir `pnpm infra:up` aur `pnpm db:migrate` |
| Shell script `\r: command not found`               | CRLF line endings                                       | `.gitattributes` hai. Purani files ke liye `git add --renormalize .`                                |

---

## Cheat sheet

| Command                                           | Kaam                                     |
| ------------------------------------------------- | ---------------------------------------- |
| `pnpm dev`                                        | Sab apps dev mode mein                   |
| `pnpm --filter @repo/web dev`                     | Sirf ek app                              |
| `pnpm build`                                      | Sab build                                |
| `pnpm check`                                      | CI wale saare checks                     |
| `pnpm test`                                       | Saare tests                              |
| `pnpm format`                                     | Formatting theek karo                    |
| `pnpm infra:up` / `infra:down`                    | Postgres + RabbitMQ start/stop           |
| `pnpm db:migrate`                                 | Database migrations                      |
| `pnpm --filter @repo/db generate`                 | Schema se nayi migration banao (Drizzle) |
| `docker compose logs -f rabbitmq`                 | RabbitMQ ke logs                         |
| `docker compose exec postgres psql -U app -d app` | Database mein SQL chalao                 |

Monorepo ka part khatam. Ab [02-docker](../02-docker/README.md) mein dekhte hain ki ye code production tak kaise pahunchta hai.
