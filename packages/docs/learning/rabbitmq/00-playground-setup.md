# 00: Playground setup

Seekhne ke liye ek alag folder banayenge jahan khul ke experiment kar sako. Kuch tootega to bas folder mita do. Project ka repo saaf rehta hai.

```
E:\idea fatte\
├── notes\                ← project (yahan se RabbitMQ chalta hai)
└── rabbit-playground\    ← seekhne ke experiments (repo se bahar)
```

---

## Step 1: RabbitMQ chalao

RabbitMQ pehle se project ke `docker-compose.yml` mein hai. Notes repo se:

```bash
cd "E:/idea fatte/notes"
pnpm infra:up
```

Check karo:

```bash
docker ps --format "table {{.Names}}\t{{.Status}}"
# study-workspace-dev-rabbitmq-1   Up ... (healthy)
```

## Step 2: dashboard kholo

Browser mein **http://localhost:15672**, user `app`, password `app`.

Ye RabbitMQ ka control panel hai. Har experiment ke saath yahan dekhte rehna: queues mein kitne messages hain, kaun connect hai. Ye seekhne ka sabse bada hathiyaar hai.

## Step 3: playground folder

```bash
mkdir "E:/idea fatte/rabbit-playground"
cd "E:/idea fatte/rabbit-playground"
```

Isme `package.json` banao (copy-paste):

```json
{
  "name": "rabbit-playground",
  "private": true,
  "type": "module",
  "dependencies": {
    "amqplib": "2.2.0",
    "zod": "4.6.7"
  },
  "devDependencies": {
    "@types/node": "24.19.2",
    "tsx": "4.23.15",
    "typescript": "6.0.3"
  }
}
```

Phir:

```bash
pnpm install
```

| Line               | Kyun                                                                    |
| ------------------ | ----------------------------------------------------------------------- |
| `"type": "module"` | Taaki code mein seedha `await connect(...)` likh sako (top-level await) |
| `amqplib`          | Node ka RabbitMQ client, wahi version jo humare `apps/worker` mein hai  |
| `zod`              | Chapter 09 mein messages validate karne ke liye                         |
| `tsx`              | `.ts` file seedha chalane ke liye: `pnpm tsx file.ts`                   |

## Step 4: chalane ka tareeka

Har chapter mein `.ts` files hongi, jaise `03-send.ts`. File banao, code paste karo, aur:

```bash
pnpm tsx 03-send.ts
```

Jo script hamesha chalti rehti hai (consumers), use `Ctrl+C` se band karna.

Saare scripts ye URL use karte hain:

```ts
const URL = process.env.RABBITMQ_URL ?? "amqp://app:app@localhost:5672";
//                                      protocol  user pass  host     port
```

---

## Kaam ke commands

Dashboard ke alawa terminal se bhi RabbitMQ dekh sakte ho:

```bash
# saari queues: total, ready, unacked messages
docker exec study-workspace-dev-rabbitmq-1 rabbitmqctl list_queues name messages messages_ready messages_unacknowledged

# ek queue khaali karo
docker exec study-workspace-dev-rabbitmq-1 rabbitmqctl purge_queue grading

# ek queue delete karo
docker exec study-workspace-dev-rabbitmq-1 rabbitmqctl delete_queue grading
```

Baar-baar lamba command likhne se bachne ke liye Git Bash mein ek shortcut bana lo:

```bash
alias rmq="docker exec study-workspace-dev-rabbitmq-1 rabbitmqctl"
rmq list_queues name messages
```

> Dashboard mein bhi yahi kaam ho jaate hain: **Queues and Streams** tab → queue pe click → neeche **Purge** ya **Delete**.

---

## Tutorial khatam hone pe

Demo queues ke naam `demo.` se shuru hote hain, taaki asli project ki queues se na takraayein. Saaf karna ho to dashboard mein unhe delete kar do. RabbitMQ band karna ho to notes repo se `pnpm infra:down` (data volume mein bacha rehta hai).

Ab [01: Queue kyun chahiye?](01-queue-kyun-chahiye.md)
