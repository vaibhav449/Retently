# 04: Production stack (VM pe kya chalta hai)

## Big picture

```
                      Internet
                         │  sirf port 80 aur 443 khule
                         ▼
┌──────────────────────── VM ─────────────────────────────────────────┐
│                    ┌─────────┐                                      │
│                    │  Caddy  │  HTTPS, compression, routing         │
│                    └────┬────┘                                      │
│              /events*   │   baaki sab                               │
│           ┌─────────────┴──────────────┐                            │
│           ▼                            ▼                            │
│     ┌──────────┐                 ┌──────────┐                       │
│     │ realtime │ :4000           │   web    │ :3000                 │
│     └──────────┘                 └──────────┘                       │
│                                                                     │
│     ┌──────────┐   amqp :5672   ┌──────────┐                        │
│     │  worker  │ ─────────────▶ │ rabbitmq │  dashboard sirf        │
│     └──────────┘                └──────────┘  VM ke localhost:15672 │
│                                                                     │
│     ┌──────────┐   :5432        ┌──────────┐                        │
│     │ migrate  │ ─────────────▶ │ postgres │  data → pgdata volume  │
│     │(one-off) │                └──────────┘                        │
│     └──────────┘                                                    │
│          sab ek private Docker network mein, naam se baat           │
└─────────────────────────────────────────────────────────────────────┘
```

**Security ka sabse bada faisla:** sirf Caddy ke ports internet pe khule hain. Postgres aur RabbitMQ ka koi port bahar nahi hai. Woh sirf Docker ke andar ke network mein dikhte hain. Database tak pahunchne ke liye pehle VM mein SSH karna padega.

Ye sab ek file mein likha hai: `deploy/compose.prod.yml`. Deploy pipeline isko VM pe copy karti hai.

---

## `compose.prod.yml` hisse-hisse

### Common settings: YAML anchor

```yaml
x-app: &app
  restart: unless-stopped
  init: true
  logging:
    driver: json-file
    options:
      max-size: "10m"
      max-file: "3"
```

`x-` se shuru hone wale keys ko compose ignore karta hai. Ye bas YAML ka "variable" hai. `&app` isko naam deta hai, aur services mein `<<: *app` likhne se ye settings wahan merge ho jaati hain. Teen apps, ek baar likha.

- **`restart: unless-stopped`**: container crash ho ya VM reboot ho, Docker usko wapas start karega. Worker isi pe nirbhar hai: RabbitMQ connection toota to worker jaan-boojh ke exit karta hai, aur Docker fresh start deta hai.
- **`init: true`**: chapter 03 ka signals wala point.
- **`logging`**: har container ke logs max 3 files × 10 MB. Iske bina logs mahino mein VM ki poori disk bhar dete hain. Ye production ki ek classic galti hai.

### Images: variables se

```yaml
web:
  <<: *app
  image: ${IMAGE_PREFIX:?set IMAGE_PREFIX in .env}-web:${IMAGE_TAG:-latest}
```

- `${IMAGE_PREFIX:?message}`: ye variable **zaroori** hai. Nahi mila to compose ye message dikha ke ruk jaayega, galat cheez chalayega nahi.
- `${IMAGE_TAG:-latest}`: na mile to `latest`. Deploy script hamesha git commit ka SHA deti hai (`IMAGE_TAG=3f9a1c7...`), taaki pata rahe kaunsa commit live hai.

Variables kahan se aate hain? VM pe `/opt/study-workspace/.env` file se. Compose usi folder ki `.env` apne aap padhta hai. Template: `deploy/.env.example`.

### Caddy: akela darwaza

```yaml
caddy:
  image: caddy:2-alpine
  ports:
    - "80:80"
    - "443:443"
    - "443:443/udp"
  environment:
    SITE_ADDRESS: ${SITE_ADDRESS:?set SITE_ADDRESS in .env}
  volumes:
    - ./Caddyfile:/etc/caddy/Caddyfile:ro
    - caddy_data:/data
    - caddy_config:/config
  depends_on:
    web:
      condition: service_healthy
    realtime:
      condition: service_healthy
```

- `443/udp`: HTTP/3, jo naye browsers use karte hain.
- **`caddy_data` volume**: isme HTTPS certificates rehte hain. Ye volume na ho to har restart pe Caddy naya certificate maangega, aur Let's Encrypt ki rate limit lag sakti hai (ek domain ke liye ek hafte mein limited certificates).
- `depends_on ... service_healthy`: Caddy tab start hoga jab web aur realtime healthy hon.

### Worker

```yaml
worker:
  <<: *app
  image: ${IMAGE_PREFIX:?set IMAGE_PREFIX in .env}-worker:${IMAGE_TAG:-latest}
  environment:
    RABBITMQ_URL: amqp://${RABBITMQ_USER:?}:${RABBITMQ_PASSWORD:?}@rabbitmq:5672
  depends_on:
    rabbitmq:
      condition: service_healthy
```

`rabbitmq:5672`: host ka naam `rabbitmq` hai, yaani service ka naam. Docker ka internal DNS service naam ko container ke IP mein badal deta hai.

### Migrate: one-off job

```yaml
migrate:
  image: ${IMAGE_PREFIX:?set IMAGE_PREFIX in .env}-migrate:${IMAGE_TAG:-latest}
  profiles: ["tools"]
  environment:
    DATABASE_URL: postgres://${POSTGRES_USER:?}:${POSTGRES_PASSWORD:?}@postgres:5432/${POSTGRES_DB:?}
  depends_on:
    postgres:
      condition: service_healthy
```

`profiles: ["tools"]` ka matlab: `docker compose up` ise **chalayega nahi**. Ye sirf tab chalta hai jab naam leke bulaya jaaye: `docker compose run --rm migrate`. Deploy script yahi karti hai. Migrations lagao, container band, khatam.

### Postgres

```yaml
postgres:
  image: pgvector/pgvector:pg18
  restart: unless-stopped
  shm_size: 256mb
  volumes:
    - pgdata:/var/lib/postgresql
  healthcheck:
    test: ["CMD-SHELL", "pg_isready -U $${POSTGRES_USER} -d $${POSTGRES_DB}"]
```

- **`shm_size: 256mb`**: Docker containers ko default sirf 64 MB shared memory deta hai. Postgres badi queries (parallel workers) ke liye isse zyada maangta hai, aur kam pade to queries ajeeb errors ke saath fail hoti hain.
- **`$${POSTGRES_USER}`**: double `$`. Ek `$` hota to compose khud is variable ko file padhte waqt bharne ki koshish karta. `$$` = "ye `$` container ke shell ke liye chhod do". Shell container ke andar ka `POSTGRES_USER` use karta hai.

### RabbitMQ

```yaml
rabbitmq:
  image: rabbitmq:4-management-alpine
  restart: unless-stopped
  hostname: rabbitmq
  ports:
    - "127.0.0.1:15672:15672"
```

- `hostname: rabbitmq`: chapter 01 wala point. Queues ka data hostname se juda hota hai.
- `127.0.0.1:15672`: dashboard sirf **VM ke andar** se khulta hai, internet se nahi. Tum apne laptop se SSH tunnel bana ke dekh sakte ho (chapter 06). RabbitMQ seekhte waqt production ki queues dekhna kaam aayega.

---

## Caddyfile: routing aur HTTPS

```
{$SITE_ADDRESS} {
	encode zstd gzip

	handle /events* {
		reverse_proxy realtime:4000
	}

	handle {
		reverse_proxy web:3000
	}
}
```

- **`{$SITE_ADDRESS}`**: environment variable se aata hai.
  - Domain diya (jaise `study.example.com`) → Caddy **apne aap** Let's Encrypt se HTTPS certificate leta hai, renew karta hai, aur HTTP ko HTTPS pe redirect karta hai. Koi certbot, koi cron nahi.
  - `:80` diya → sirf HTTP, VM ke IP pe. Jab tak domain nahi hai, ye theek hai.
- **`encode zstd gzip`**: responses compress, page jaldi load.
- **`handle /events*`**: `/events` wale requests realtime ko. WebSocket ka "upgrade" Caddy apne aap sambhal leta hai, alag config nahi chahiye.
- **`handle { ... }`**: baaki sab web ko.

**Ek domain, path se routing kyun?** `app.com/events` aur `app.com/`, dono same origin hain. Login cookies dono ko apne aap milengi. Agar realtime `ws.app.com` pe hota, to cookies aur CORS ki alag pareshani hoti. Aage Anurag ka `/collab` (Hocuspocus) bhi isi tarah ek `handle /collab*` block se judega.

---

## `deploy.sh`: VM pe deploy kaise hota hai

```sh
#!/usr/bin/env sh
set -eu

cd "$(dirname "$0")"
: "${IMAGE_TAG:?IMAGE_TAG is required}"
export IMAGE_TAG

compose() {
  docker compose -f compose.prod.yml "$@"
}

echo "==> Pulling images for $IMAGE_TAG"
compose --profile tools pull

echo "==> Starting Postgres and RabbitMQ"
compose up -d --wait postgres rabbitmq

echo "==> Applying database migrations"
compose run --rm migrate

echo "==> Starting the new version (waits for health checks)"
compose up -d --wait --remove-orphans

echo "==> Removing images unused for a week (recent ones stay for rollbacks)"
docker image prune -af --filter "until=168h"
```

| Line                             | Kyun                                                                                                                       |
| -------------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| `set -eu`                        | `-e`: koi command fail → script wahin ruk jaaye. `-u`: undefined variable = error                                          |
| `: "${IMAGE_TAG:?...}"`          | Bina tag ke deploy mat karo                                                                                                |
| `--profile tools pull`           | Migrate ki image bhi pull ho (warna profile ki wajah se skip hoti)                                                         |
| `up -d --wait postgres rabbitmq` | Pehle database aur queue healthy                                                                                           |
| `run --rm migrate`               | **Naya code aane se pehle** database update. Fail hua to `set -e` deploy rok deta hai, aur purana version chalta rehta hai |
| `up -d --wait --remove-orphans`  | Naye images se containers recreate, aur sab healthy hone tak ruko. Koi unhealthy → deploy fail dikhega                     |
| `image prune ... until=168h`     | 7 din se purani unused images hatao. Disk bachao, lekin recent images rakho taaki rollback turant ho                       |

**Migrations pehle kyun?** Naye code ko shayad naya column chahiye. Pehle code aaya aur column nahi mila to crash. Pehle migration, phir code.

**Downtime?** `up -d` containers recreate karta hai, to har deploy pe web/realtime kuch second ke liye band rehte hain. Zero-downtime ke liye blue-green deployment ya Kubernetes jaisi cheezein lagti hain. Abhi ke liye ye theek hai.

---

## Production stack apne laptop pe test karna

Maine setup ke time yahi kiya tha, taaki VM pe jaane se pehle pata chale ki sab chalta hai. Tum bhi kar sakte ho.

**1. Images local naam se banao** (repo root se):

```bash
docker build -f apps/web/Dockerfile      -t sw-web:local .
docker build -f apps/realtime/Dockerfile -t sw-realtime:local .
docker build -f apps/worker/Dockerfile   -t sw-worker:local .
docker build -f packages/db/Dockerfile   -t sw-migrate:local .
```

**2. Ek test env file**, repo root mein `.env.prodtest` naam se. `.gitignore` ka `.env.*` pattern isko apne aap git se bahar rakhta hai:

```
IMAGE_PREFIX=sw
IMAGE_TAG=local
SITE_ADDRESS=:80
POSTGRES_USER=app
POSTGRES_PASSWORD=localtest123
POSTGRES_DB=app
RABBITMQ_USER=app
RABBITMQ_PASSWORD=localtest456
```

`IMAGE_PREFIX=sw` + `IMAGE_TAG=local` → compose `sw-web:local` dhoondhega, jo abhi banayi.

**3. Port ka override:** tumhare laptop pe 80 aur 8080 busy ho sakte hain (8080 `basic-chat-web-1` le raha hai), isliye Caddy ko 18080 pe laao. File `prodtest.override.yml` (test ke baad delete kar dena):

```yaml
services:
  caddy:
    ports: !override
      - "18080:80"
```

`!override` ka matlab: original ports ki list hatao, ye lagao. Iske bina compose dono lists jod deta.

**4. Wahi steps jo `deploy.sh` karta hai:**

```bash
C="docker compose -p sw-prodtest -f deploy/compose.prod.yml -f prodtest.override.yml --env-file .env.prodtest"
$C up -d --wait postgres rabbitmq
$C run --rm migrate
$C up -d --wait
```

`-p sw-prodtest` alag project naam deta hai, taaki tumhare dev containers se na takraaye.

**5. Test:**

```bash
curl localhost:18080/                 # web page
curl localhost:18080/api/health       # {"status":"ok","service":"web",...}
```

WebSocket ke liye `apps/realtime` folder se:

```bash
node --input-type=module -e "
import { WebSocket } from 'ws';
const ws = new WebSocket('ws://localhost:18080/events');
ws.on('open', () => ws.send(JSON.stringify({ type: 'ping', payload: 'hi' })));
ws.on('message', (d) => { console.log(d.toString()); ws.close(); });
"
```

Setup ke time asli output tha: `{"type":"echo","payload":"through caddy","request_id":"c1"}`. Request Caddy → realtime → wapas aaya.

**6. Saaf karo:**

```bash
$C --profile tools down -v       # containers + test volumes hatao
```
