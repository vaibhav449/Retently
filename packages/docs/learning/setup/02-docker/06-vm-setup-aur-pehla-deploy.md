# 06: VM setup aur pehla deploy

Khaali VM se live app tak, step by step. Pehli baar ~1 ghanta lagega. Uske baad har deploy bas `git push` hai.

## Kya chahiye

- **VM:** Ubuntu 24.04, kam se kam **2 vCPU, 4 GB RAM**, 20+ GB disk. (Images CI pe banti hain, VM pe nahi. Lekin Postgres + RabbitMQ + 3 apps + Caddy saath chalte hain, to 4 GB safe hai.)
- **Architecture:** amd64/x86_64. ARM VM ke liye [chapter 05](05-ci-cd-github-actions.md#ek-zaroori-note-cpu-architecture) ka note padho.
- **Public IP** aur root/sudo SSH access.
- _(Optional)_ **Domain:** HTTPS ke liye. Bina domain ke bhi chalega, bas HTTP pe.
- **GitHub repo** jisme ye code push hoga.

---

## Step 0: GitHub repo aur branch ka naam

Abhi tumhara local repo `git init` se bana hai, branch ka naam `master` hai, aur koi commit nahi hai. Workflows `main` pe chalte hain:

```bash
git branch -M main
git add -A
git status                 # check: docs/ aur .env list mein NAHI hone chahiye
git commit -m "Set up monorepo, Docker images and CI/CD"
```

GitHub pe ek naya **private** repo banao (README ke bina), phir:

```bash
git remote add origin git@github.com:<tumhara-user>/<repo>.git
```

> **Abhi push mat karo.** `main` pe push hote hi deploy workflow chalega, aur VM taiyaar na hone se deploy job fail hoga. Pehle neeche ke steps karo, phir push. (Galti se push ho gaya to koi nuksaan nahi. Bas deploy job laal dikhega, aur setup ke baad **Actions → Deploy → Run workflow** se dobara chala lena.)

---

## Step 1: cloud firewall

Apne cloud provider ke dashboard mein (AWS Security Group, Azure NSG, DigitalOcean Firewall...) inbound allow karo:

| Port    | Kyun              |
| ------- | ----------------- |
| 22/tcp  | SSH               |
| 80/tcp  | HTTP              |
| 443/tcp | HTTPS             |
| 443/udp | HTTP/3 (optional) |

> VM ke andar wala firewall (UFW) setup script lagayegi. Lekin cloud ka firewall **alag layer** hai. Dono jagah allow hona chahiye. "HTTPS nahi chal raha" wali aadhi problems yahin hoti hain.

---

## Step 2: VM ka one-time setup

Neeche `<admin>` = woh user jisse tum VM mein login karte ho. Provider pe depend karta hai: aksar `root` ya `ubuntu`. Apne laptop se (repo root mein):

```bash
scp deploy/setup-vm.sh <admin>@<VM_IP>:~/
ssh <admin>@<VM_IP>
sudo DEPLOY_USER=deploy APP_DIR=/opt/study-workspace bash ~/setup-vm.sh
```

`sudo` script ko root ki taakat deta hai, kyunki Docker install karna aur users banana admin ka kaam hai.

Script kya karti hai:

1. **Docker install** Docker ke official apt repository se (Ubuntu ka purana `docker.io` package nahi), aur saath mein Compose plugin.
2. **`deploy` user** banati hai aur use `docker` group mein daalti hai. GitHub Actions isi user se login karega, root se kabhi nahi.
3. **`/opt/study-workspace`** folder banati hai, jiska maalik `deploy` hai.
4. **UFW firewall:** sirf SSH, 80 aur 443 allow, baaki sab band.

> **Security note:** `docker` group ka member practically root jaisa hai (woh koi bhi container chala ke poore system ko chhoo sakta hai). Isliye `deploy` user ki SSH key bahut sambhal ke rakhni hai: sirf GitHub secret mein.

> **Docker aur UFW ki gotcha:** Docker jo ports publish karta hai (`ports:` in compose), woh UFW ke rules ko **bypass** kar dete hain, kyunki Docker seedha iptables mein apne rules daalta hai. Isliye humne sirf Caddy ke ports publish kiye hain, aur RabbitMQ ka dashboard `127.0.0.1` pe bind kiya hai. Kabhi kisi database ka port `"5432:5432"` mat likhna. Woh poore internet pe khul jaayega, chahe UFW kuch bhi kahe.

---

## Step 3: deploy wali SSH key

Ye key sirf GitHub Actions ke liye hai. Apni personal key mat use karna. Laptop pe (Git Bash):

```bash
ssh-keygen -t ed25519 -f ~/.ssh/study_workspace_deploy -C "github-actions-deploy" -N ""
```

Do files bani:

- `~/.ssh/study_workspace_deploy`: **private** key → GitHub secret mein jaayegi
- `~/.ssh/study_workspace_deploy.pub`: **public** key → VM pe jaayegi

Public key VM pe daalo:

```bash
cat ~/.ssh/study_workspace_deploy.pub | ssh <admin>@<VM_IP> "sudo tee -a /home/deploy/.ssh/authorized_keys > /dev/null"
```

Test karo, ye `deploy` user se Docker chalana chahiye:

```bash
ssh -i ~/.ssh/study_workspace_deploy deploy@<VM_IP> docker ps
```

Khaali table aaya (sirf headings) = sahi.

---

## Step 4: VM ki fingerprint (known_hosts)

```bash
ssh-keyscan -H <VM_IP>
```

Ye kuch lines print karega. Poora output copy karke rakh lo. Ye `VM_SSH_KNOWN_HOSTS` secret banega.

---

## Step 5: VM pe `.env`

```bash
ssh -i ~/.ssh/study_workspace_deploy deploy@<VM_IP>
cd /opt/study-workspace
nano .env
```

`deploy/.env.example` ka content daalo aur bharo:

```
IMAGE_PREFIX=ghcr.io/<github-user>/<repo>
SITE_ADDRESS=:80
POSTGRES_USER=app
POSTGRES_PASSWORD=<openssl rand -hex 24 ka output>
POSTGRES_DB=app
RABBITMQ_USER=app
RABBITMQ_PASSWORD=<openssl rand -hex 24 ka output>
```

- **`IMAGE_PREFIX` poora lowercase** hona chahiye, chahe GitHub username mein capital ho. Workflow bhi lowercase hi push karta hai.
- Passwords banane ke liye VM pe hi `openssl rand -hex 24` chalao. Hex isliye ki usme sirf `0-9a-f` hote hain. `@`, `/`, `:` jaise characters connection URL (`postgres://user:pass@host`) ko tod dete hain.
- Save karke (`Ctrl+O`, `Enter`, `Ctrl+X`) permissions tight karo:

```bash
chmod 600 .env
```

### Domain hai to (optional)

1. Domain ke DNS mein **A record** banao: `study.tumharadomain.com` → `<VM_IP>`.
2. `.env` mein `SITE_ADDRESS=study.tumharadomain.com`.
3. Bas. Pehli request pe Caddy apne aap HTTPS certificate le lega. Iske liye ports 80 aur 443 bahar se khule hone chahiye (Step 1).

---

## Step 6: GitHub mein variables aur secrets

Repo pe **Settings → Secrets and variables → Actions**:

**Variables** tab → **New repository variable**:

| Naam      | Value                  |
| --------- | ---------------------- |
| `VM_HOST` | VM ka IP (ya domain)   |
| `VM_USER` | `deploy`               |
| `APP_DIR` | `/opt/study-workspace` |

**Secrets** tab → **New repository secret**:

| Naam                 | Value                                                                                     |
| -------------------- | ----------------------------------------------------------------------------------------- |
| `VM_SSH_KEY`         | `~/.ssh/study_workspace_deploy` file ka **poora** content, `-----BEGIN` se `-----END` tak |
| `VM_SSH_KNOWN_HOSTS` | Step 4 ka `ssh-keyscan` output                                                            |

Private key copy karne ke liye: `cat ~/.ssh/study_workspace_deploy`.

---

## Step 7: pehla deploy

```bash
git push -u origin main
```

GitHub pe **Actions** tab kholo. "Deploy" run mein dikhega:

1. **CI** (checks + migrations): ~2-4 min
2. **Image (web/realtime/worker/migrate)**: 4 parallel jobs. Pehli baar ~5-8 min, baad mein cache se kaafi tez
3. **Deploy to VM**: ~1-2 min

Sab green? Check karo:

```bash
curl http://<VM_IP>/api/health
# {"status":"ok","service":"web","uptimeSeconds":12}
```

Browser mein `http://<VM_IP>` kholo: "Study Workspace" page dikhega.

---

## VM pe roz ke kaam

Pehle `ssh -i ~/.ssh/study_workspace_deploy deploy@<VM_IP>`, phir `cd /opt/study-workspace`:

| Kaam                      | Command                                                               |
| ------------------------- | --------------------------------------------------------------------- |
| Kya chal raha hai, health | `docker compose -f compose.prod.yml ps`                               |
| Ek service ke live logs   | `docker compose -f compose.prod.yml logs -f web`                      |
| Ek service restart        | `docker compose -f compose.prod.yml restart worker`                   |
| Database mein SQL         | `docker compose -f compose.prod.yml exec postgres psql -U app -d app` |
| Rollback                  | `IMAGE_TAG=<purana-sha> ./deploy.sh`                                  |
| Disk check                | `df -h` aur `docker system df`                                        |

### RabbitMQ dashboard (SSH tunnel se)

Dashboard sirf VM ke andar `127.0.0.1:15672` pe hai. Laptop se:

```bash
ssh -i ~/.ssh/study_workspace_deploy -L 15672:127.0.0.1:15672 deploy@<VM_IP>
```

Ye terminal khula rakho aur browser mein http://localhost:15672 kholo. Login: VM ki `.env` wala `RABBITMQ_USER` / `RABBITMQ_PASSWORD`. Tunnel ka matlab: laptop ka port 15672 → encrypted SSH → VM ka 127.0.0.1:15672. Internet pe dashboard kabhi khula nahi.

---

## Backups (production ka sabse zaroori kaam)

Container aur VM dobara ban sakte hain. Database ka data nahi. Backup:

```bash
docker compose -f compose.prod.yml exec -T postgres pg_dump -U app app | gzip > backup-$(date +%F).sql.gz
```

Restore:

```bash
gunzip -c backup-2026-10-17.sql.gz | docker compose -f compose.prod.yml exec -T postgres psql -U app -d app
```

Isko `cron` se roz chalao, aur backup files VM ke **bahar** bhi rakho (jaise kisi storage bucket mein). VM ki disk udd gayi to wahin rakhe backup bhi udd jaayenge.

---

## Jab kuch toote

| Error / lakshan                          | Wajah                                                   | Solution                                                          |
| ---------------------------------------- | ------------------------------------------------------- | ----------------------------------------------------------------- |
| `Permission denied (publickey)`          | Public key VM pe nahi, ya secret mein galat private key | Step 3 dobara. Secret mein BEGIN/END lines samet poori key ho     |
| `Host key verification failed`           | `VM_SSH_KNOWN_HOSTS` galat ya VM dobara bana            | `ssh-keyscan -H <VM_IP>` dobara chala ke secret update karo       |
| `denied: ... ghcr.io` (pull pe)          | Package access ya `IMAGE_PREFIX` galat                  | `IMAGE_PREFIX` lowercase aur bilkul `ghcr.io/<owner>/<repo>` ho   |
| `set IMAGE_PREFIX in .env`               | VM pe `.env` nahi ya variable missing                   | Step 5                                                            |
| Deploy job: `container ... is unhealthy` | App start nahi ho rahi                                  | VM pe `logs <service>` dekho. Aksar env var ya migration ka issue |
| Browser pe site nahi khulti              | Cloud firewall mein 80/443 band                         | Step 1                                                            |
| HTTPS certificate nahi milta             | DNS VM pe point nahi kar raha, ya 80/443 band           | `nslookup <domain>` se IP check, firewall check                   |
| `no space left on device`                | Purani images ya logs                                   | `docker system df`, `docker image prune -a`                       |

---

## Aage ke liye hardening

Ye abhi zaroori nahi, lekin asli users aane se pehle karna:

- [ ] Root login aur password SSH band karo (`/etc/ssh/sshd_config` mein `PermitRootLogin no`, `PasswordAuthentication no`)
- [ ] `unattended-upgrades`: Ubuntu ke security patches apne aap
- [ ] `fail2ban`: SSH pe baar-baar galat login karne walon ko block
- [ ] Roz ka database backup, VM ke bahar
- [ ] Uptime monitoring: koi free service jo har minute `/api/health` check kare aur down hone pe alert de

Badhai ho. Isse aage ka har deploy: **code likho → PR → merge → live.**
