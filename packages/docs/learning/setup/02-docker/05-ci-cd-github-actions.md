# 05: CI/CD with GitHub Actions

## CI aur CD ka matlab

- **CI (Continuous Integration):** har change pe code apne aap check ho: lint, typecheck, tests, build. Toota hua code `main` tak na pahunche.
- **CD (Continuous Deployment):** `main` mein jo bhi aaye, woh apne aap production (VM) pe deploy ho. Haath se SSH karke kuch nahi chalana.

Humari pipeline:

```
PR khula / naya commit PR mein
        │
        ▼
  ci.yml ─── checks (lint, typecheck, test, build, format)
         └── migrations (asli Postgres pe migrations chalao)
        │
        ▼  ✓ ya ✗ PR pe dikhta hai

main pe push (PR merge)
        │
        ▼
  deploy.yml
   ├── ci          (wahi ci.yml dobara: pass hua tabhi aage)
   ├── images      (4 images ek saath: web, realtime, worker, migrate → GHCR)
   └── deploy      (SSH → VM → deploy.sh)
```

---

## GitHub Actions ke basic shabd

| Shabd               | Matlab                                                                                                  |
| ------------------- | ------------------------------------------------------------------------------------------------------- |
| **Workflow**        | `.github/workflows/` mein ek YAML file. Humare do hain: `ci.yml`, `deploy.yml`                          |
| **Trigger** (`on:`) | Workflow kab chale: PR pe, push pe, ya button dabane pe                                                 |
| **Job**             | Ek kaam, jo ek **fresh** virtual machine ("runner") pe chalta hai. Jobs by default parallel chalte hain |
| **Step**            | Job ke andar ek kadam: ya to koi command (`run:`), ya koi bani-banayi action (`uses:`)                  |
| **Action**          | Reusable step, jaise `actions/checkout` (code download) ya `docker/build-push-action`                   |
| **Secret**          | Chhupi value (SSH key). Logs mein `***` dikhti hai                                                      |
| **Variable**        | Normal setting (VM ka IP). Secret nahi                                                                  |
| **`GITHUB_TOKEN`**  | Har run ko GitHub apne aap ek temporary token deta hai. Run khatam, token expire                        |
| **`permissions`**   | Us token ko kya-kya karne ki ijaazat hai. Jitni kam, utna safe                                          |

---

## `ci.yml` walkthrough

### Kab chalta hai

```yaml
on:
  pull_request:
  workflow_call:
```

- `pull_request`: har PR pe aur PR mein har naye commit pe.
- `workflow_call`: doosra workflow ise function ki tarah bula sakta hai. `deploy.yml` yahi karta hai, taaki CI ka YAML do baar na likhna pade.

```yaml
concurrency:
  group: ci-${{ github.workflow }}-${{ github.ref }}
  cancel-in-progress: ${{ github.event_name == 'pull_request' }}

permissions:
  contents: read
```

- `concurrency`: PR mein jaldi-jaldi do commit kiye to purana CI run cancel. Sirf latest ka result maayne rakhta hai, aur runner ka time bachta hai.
- `permissions: contents: read`: CI sirf code padh sakta hai, kuch likh nahi sakta.

### Job 1: `checks`

```yaml
steps:
  - uses: actions/checkout@v7 # repo ka code runner pe

  - uses: pnpm/action-setup@v6 # pnpm install (version package.json ke "packageManager" se)

  - uses: actions/setup-node@v7
    with:
      node-version-file: .nvmrc # Node 24.21.0, laptop aur Docker jaisa
      cache: pnpm # pnpm ka store cache: agla run tez

  - run: pnpm install --frozen-lockfile

  - name: Restore Turborepo cache
    uses: actions/cache@v6
    with:
      path: .turbo/cache
      key: turbo-${{ runner.os }}-${{ github.sha }}
      restore-keys: turbo-${{ runner.os }}-

  - run: pnpm format:check

  - run: pnpm turbo run lint typecheck test build
```

**Turbo cache ki key ka trick:** `key` mein commit SHA hai, jo har baar naya hota hai, to exact match kabhi nahi milega. Tab `restore-keys` (`turbo-Linux-`) se **sabse naya purana cache** utha liya jaata hai. Turbo us cache mein se jo packages nahi badle unke results reuse karta hai. Run ke end mein naye SHA ke naam se naya cache save hota hai. Matlab har run pichhle run ke kaam ka fayda uthata hai.

Step order bhi soch ke rakha hai: `format:check` sabse sasta hai, isliye pehle. Fail hua to mehnge build tak pahunche hi nahi.

### Job 2: `migrations`

```yaml
services:
  postgres:
    image: pgvector/pgvector:pg18
    env:
      POSTGRES_USER: app
      POSTGRES_PASSWORD: app
      POSTGRES_DB: app
    ports:
      - 5432:5432
    options: >-
      --health-cmd "pg_isready -U app -d app"
      --health-interval 5s
      --health-timeout 5s
      --health-retries 10
steps:
  # ...checkout, pnpm, node, install...
  - run: pnpm db:migrate
  - name: Run again to prove migrations are idempotent
    run: pnpm db:migrate
```

`services:` job ke saath ek asli Postgres container chalata hai, wahi image jo production mein hai. Migrations ek khaali database pe chalti hain, phir **dobara** chalti hain. Dusri baar bhi pass hona zaroori hai (idempotent: kitni bhi baar chalao, result same). Toota hua migration yahin pakda jaata hai, production database tak nahi pahunchta.

Dono jobs (`checks`, `migrations`) **ek saath** chalte hain, alag runners pe.

---

## `deploy.yml` walkthrough

### Trigger aur concurrency

```yaml
on:
  push:
    branches: [main]
  workflow_dispatch:

concurrency:
  group: deploy-production
  cancel-in-progress: false
```

- `push` to `main`: PR merge hua → deploy.
- `workflow_dispatch`: GitHub pe **Actions → Deploy → Run workflow** button. Bina naye commit ke dobara deploy karna ho to.
- `cancel-in-progress: false`: CI ke ulat, deploy ko **beech mein kabhi cancel nahi** karte. Aadha deploy (migrations ho gayi, containers nahi) sabse buri halat hai. Naya deploy purane ke khatam hone ka intezaar karta hai.

### Job `ci`: pehle checks

```yaml
ci:
  name: CI
  uses: ./.github/workflows/ci.yml
```

Wahi `ci.yml` bulaya. Fail hua to aage ke jobs chalenge hi nahi (`needs: ci`).

### Job `images`: 4 images ek saath (matrix)

```yaml
images:
  name: Image (${{ matrix.image }})
  needs: ci
  permissions:
    contents: read
    packages: write # sirf is job ko GHCR pe push karne ki ijaazat
  strategy:
    matrix:
      include:
        - image: web
          dockerfile: apps/web/Dockerfile
        - image: realtime
          dockerfile: apps/realtime/Dockerfile
        - image: worker
          dockerfile: apps/worker/Dockerfile
        - image: migrate
          dockerfile: packages/db/Dockerfile
```

**Matrix** = ek job ka template, 4 values ke saath. GitHub 4 alag jobs **parallel** chalata hai. Ek image banane mein jitna time, utne mein charon.

Steps:

```yaml
- name: Image prefix (registry paths must be lowercase)
  id: image
  run: echo "prefix=ghcr.io/${GITHUB_REPOSITORY,,}" >> "$GITHUB_OUTPUT"
```

`GITHUB_REPOSITORY` kuch aisa hota hai: `MyName/study-workspace`. Docker image ke naam mein capital letters allowed nahi. `${VAR,,}` bash ka trick hai jo sab lowercase kar deta hai. Result step ka output banta hai, jo aage `steps.image.outputs.prefix` se use hota hai.

```yaml
- uses: docker/setup-buildx-action@v4 # BuildKit (multi-stage parallel, cache)

- uses: docker/login-action@v4
  with:
    registry: ghcr.io
    username: ${{ github.actor }}
    password: ${{ secrets.GITHUB_TOKEN }} # koi personal token nahi chahiye

- uses: docker/build-push-action@v7
  with:
    context: .
    file: ${{ matrix.dockerfile }}
    push: true
    tags: |
      ${{ steps.image.outputs.prefix }}-${{ matrix.image }}:${{ github.sha }}
      ${{ steps.image.outputs.prefix }}-${{ matrix.image }}:latest
    cache-from: type=gha,scope=${{ matrix.image }}
    cache-to: type=gha,mode=max,scope=${{ matrix.image }}
```

- **GHCR** (GitHub Container Registry): GitHub ki apni image registry. Repo ke saath free, aur `GITHUB_TOKEN` se login ho jaata hai.
- **Do tags:** `:<commit-sha>` (pakka pata hai kaunsa code hai, aur rollback ke kaam aata hai) aur `:latest` (sabse naya, haath se debug ke liye).
- **`cache-to: type=gha,mode=max`**: Docker layers GitHub ke cache mein save. `mode=max` = beech ki stages (deps, builder) bhi save, sirf final nahi. Agli baar dependencies nahi badli to `deps` stage cache se aayegi. Har image ka `scope` alag, taaki ek dusre ka cache na mitaayein.

### Job `deploy`: VM pe

```yaml
deploy:
  needs: images
  permissions:
    contents: read
    packages: read
  env:
    VM_HOST: ${{ vars.VM_HOST }}
    VM_USER: ${{ vars.VM_USER }}
    APP_DIR: ${{ vars.APP_DIR }}
    IMAGE_TAG: ${{ github.sha }}
```

- `vars.*` = repository **variables** (secret nahi): VM ka IP, user, folder.
- `secrets.*` = repository **secrets**: SSH key.

**Step 1: SSH taiyaar karo**

```yaml
- name: Configure SSH
  env:
    SSH_KEY: ${{ secrets.VM_SSH_KEY }}
    KNOWN_HOSTS: ${{ secrets.VM_SSH_KNOWN_HOSTS }}
  run: |
    install -m 700 -d ~/.ssh
    printf '%s\n' "$SSH_KEY" > ~/.ssh/id_ed25519
    chmod 600 ~/.ssh/id_ed25519
    printf '%s\n' "$KNOWN_HOSTS" > ~/.ssh/known_hosts
```

**`known_hosts` kyun?** SSH connect karte waqt runner ko kaise pata ki saamne sach mein tumhara VM hai, koi beech mein baitha hacker nahi (man-in-the-middle)? `known_hosts` mein VM ki "fingerprint" pehle se likhi hai. Match nahi hua to SSH connect hi nahi karega. Internet pe bahut tutorials `StrictHostKeyChecking=no` likhte hain, jo ye check band kar deta hai. **Kabhi mat karna.**

Secrets `run:` script mein seedhe `${{ }}` se nahi, `env:` se aate hain. Ye GitHub ki security guideline hai, taaki koi value script ka code na ban jaaye.

**Step 2: files copy**

```yaml
- run: scp deploy/compose.prod.yml deploy/Caddyfile deploy/deploy.sh "$VM_USER@$VM_HOST:$APP_DIR/"
```

Production ka config bhi git mein hai, aur har deploy pe VM pe update hota hai. VM pe haath se kuch edit nahi karna padta (siwaye `.env` ke).

**Step 3: VM ko GHCR login**

```yaml
- run: |
    # shellcheck disable=SC2029
    printf '%s' "$GHCR_TOKEN" | ssh "$VM_USER@$VM_HOST" "docker login ghcr.io -u '$GHCR_USER' --password-stdin"
```

Images private hain, to VM ko pull karne ke liye login chahiye. Hum **isi job ka `GITHUB_TOKEN`** bhejte hain:

- Token **stdin** se jaata hai, command line pe nahi (command line VM ki process list mein dikh sakti hai).
- Ye token job khatam hote hi **expire** ho jaata hai. VM pe koi lamba chalne wala password nahi rakhna padta.
- Last step `docker logout` se VM pe se bhi hata deta hai (`if: always()` = deploy fail ho tab bhi).

**Step 4: deploy**

```yaml
- run: |
    # shellcheck disable=SC2029
    ssh "$VM_USER@$VM_HOST" "cd '$APP_DIR' && chmod +x deploy.sh && IMAGE_TAG='$IMAGE_TAG' ./deploy.sh"
```

VM pe `deploy.sh` chalti hai ([chapter 04](04-production-stack.md)): pull, migrate, restart, health checks ka intezaar. Koi container healthy nahi hua → script fail → GitHub pe deploy job laal.

> `# shellcheck disable=SC2029`: linter ko bata rahe hain ki variables jaan-boojh ke **runner pe** bhare ja rahe hain aur VM ko unki values bheji ja rahi hain.

---

## Git SHA se tag kyun

- **Traceability:** VM pe `docker compose ps` se image ka tag dikhega, aur wahi commit GitHub pe dhoondh lo. "Production pe kaunsa code hai?" ka jawab ek second mein.
- **Rollback:** pichhla version wapas chahiye? VM pe:

```bash
cd /opt/study-workspace
IMAGE_TAG=<purana-commit-sha> ./deploy.sh
```

Purani images 7 din tak VM pe rehti hain (`prune --filter until=168h`), to ye turant hota hai.

> **Rollback mein dhyan:** migrations sirf aage jaati hain. Agar naye version ne koi column **hata** diya tha, to purana code usko dhoondhega aur crash karega. Isliye column hatane ka safe tareeka do deploys mein hota hai: pehle code ko us column ke bina chalna sikhao, deploy karo, phir agle deploy mein column hatao ("expand, then contract").

---

## Security checklist (jo pipeline mein already hai)

- [x] Har job ki `permissions` minimum. Sirf `images` job push kar sakta hai.
- [x] Secrets `env:` se, script mein seedhe nahi.
- [x] SSH `known_hosts` se verified.
- [x] VM pe koi lamba chalne wala token nahi.
- [x] Deploy kabhi beech mein cancel nahi hota.
- [ ] _Aage ke liye:_ actions ko version tag (`@v7`) ki jagah commit SHA se pin karna, taaki koi action ka maalik chupke se code na badal sake.
- [ ] _Aage ke liye:_ GitHub **environment** `production`, jisme deploy se pehle approval maangna ho. Ye public repos mein, ya private repo pe GitHub Pro ke saath milta hai (GitHub Student Developer Pack mein Pro free hai). Tab secrets environment mein rakho aur deploy job mein `environment: production` likho.

---

## Workflows check karna (bina push kiye)

YAML mein galti push karne ke baad pata chale, isse achha pehle check karo. Setup ke time ye dono chale the, dono clean:

```bash
# Workflows ka linter (Docker se, kuch install nahi karna)
MSYS_NO_PATHCONV=1 docker run --rm -v "E:/idea fatte/notes:/repo" -w /repo rhysd/actionlint:latest

# Shell scripts ka linter
MSYS_NO_PATHCONV=1 docker run --rm -v "E:/idea fatte/notes:/mnt" -w /mnt koalaman/shellcheck:stable deploy/deploy.sh deploy/setup-vm.sh
```

`MSYS_NO_PATHCONV=1` Git Bash ke liye hai: warna woh `/repo` ko Windows path mein badal deta hai.

---

## Ek zaroori note: CPU architecture

GitHub ke runners `x86_64` (amd64) machines hain, to images bhi amd64 ki banti hain. Zyada tar cloud VMs amd64 hote hain. Lekin agar tum **ARM** VM lo (jaise Oracle Cloud ka free Ampere), to ye images wahan nahi chalengi. Tab `build-push-action` mein `platforms: linux/arm64` jodna padega (QEMU se build hoga, slow), ya ARM runner use karna padega.

---

## Khud karke dekho

1. Ek branch banao, koi file mein jaan-boojh ke formatting bigaado, push karke PR kholo. CI ka `format:check` step laal hoga. Logs padho, `pnpm format` se theek karke push karo. Green.
2. GitHub pe **Actions** tab mein pichhle runs dekho. Har job pe click karke uske steps aur logs dekho.
