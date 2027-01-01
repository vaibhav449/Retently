#!/usr/bin/env bash
# Demo only: puts the local database and uploaded PDFs back to the moment save-demo.sh ran.
# Everything done since (rehearsal answers, notes, PDFs, exams, new sign-ins) is lost. `npm run dev`
# can keep running: the script closes its database connections and the app reconnects by itself.
# Afterwards, sign in again in each browser window if the app asks.
# Usage (from the repo root): bash packages/docs/demo/restore-demo.sh
set -euo pipefail
export MSYS_NO_PATHCONV=1 # Git Bash on Windows: keep container paths like /tmp as they are
cd "$(dirname "$0")/../../.."
db=study-workspace-dev-postgres-1
snap=.data/demo-snapshot
[ -f "$snap/app.dump" ] || { echo "No snapshot yet. Run save-demo.sh first."; exit 1; }
docker cp "$snap/app.dump" "$db:/tmp/demo.dump"
# Close other connections (the dev server, Prisma Studio) so the tables can be replaced.
docker exec -i "$db" psql -U app -d app -q -At -c \
  "SELECT count(pg_terminate_backend(pid)) FROM pg_stat_activity WHERE datname = 'app' AND pid <> pg_backend_pid();" >/dev/null
docker exec "$db" pg_restore -U app -d app --clean --if-exists --no-owner /tmp/demo.dump
docker exec "$db" rm /tmp/demo.dump
rm -rf apps/web/.data/files
if [ -d "$snap/files" ]; then mkdir -p apps/web/.data && cp -r "$snap/files" apps/web/.data/files; fi
docker exec -i "$db" psql -U app -d app -At <<'SQL'
SELECT 'Restored: ' || (SELECT count(*) FROM sources) || ' notes and PDFs, '
  || (SELECT count(*) FROM items) || ' questions, '
  || (SELECT count(*) FROM review_log) || ' answers.';
SQL
