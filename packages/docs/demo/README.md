# Early demo scripts

Two throwaway shell scripts from before question generation and `npm run db:seed` existed. They need the local Docker Postgres container (`study-workspace-dev-postgres-1`) to be running.

| Script                         | What it did                                                                                     |
| ------------------------------ | ----------------------------------------------------------------------------------------------- |
| [seed-demo.sh](seed-demo.sh)   | Gave an existing account three MCQs from one biology note, so `/review` had something to ask    |
| [reset-demo.sh](reset-demo.sh) | Forgot an account's answers, so its questions were new again on `/review`; the questions stayed |

They are kept for reference only. To get demo data today, use `npm run db:seed` (see [eval/README.md](../../../eval/README.md)), which seeds simulated students with weeks of history. Usage of the scripts: `bash seed-demo.sh you@example.com`.
