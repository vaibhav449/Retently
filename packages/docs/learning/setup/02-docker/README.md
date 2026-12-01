# 02: Docker, CI/CD aur VM deployment

Monorepo samajh liya. Ab dekhte hain ki ye code tumhare laptop se nikal ke ek server (VM) pe live kaise hota hai.

1. [Docker basics](01-docker-basics.md): image, container, layer, compose
2. [Multi-stage builds](02-multi-stage-builds.md): ek Dockerfile, kai stages, chhoti image
3. [Optimisation deep dive](03-optimisation-deep-dive.md): caching, `turbo prune`, security, signals
4. [Production stack](04-production-stack.md): VM pe kya chalta hai (Compose + Caddy + deploy script)
5. [CI/CD with GitHub Actions](05-ci-cd-github-actions.md): push se deploy tak automatic
6. [VM setup aur pehla deploy](06-vm-setup-aur-pehla-deploy.md): step by step, khaali VM se live app

Poori picture ek nazar mein:

```
tumhara laptop                GitHub                          VM (Ubuntu)
──────────────                ──────                          ───────────
code + pnpm check  ──push──▶  CI: lint/test/build
                              4 images build (Docker)
                              GHCR mein push      ──SSH──▶   deploy.sh:
                                                              pull images
                                                              migrations
                                                              containers restart
                                                              ▼
                                                     Caddy (80/443) → web / realtime
```
