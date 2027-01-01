#!/usr/bin/env bash
# Demo only: saves the whole local database (every account, note, question and answer) and the
# uploaded PDFs, so restore-demo.sh can put them back exactly after a rehearsal.
# The snapshot holds password hashes and sessions, so it is kept in .data/ (gitignored). Never commit it.
# Usage (from the repo root): bash packages/docs/demo/save-demo.sh
set -euo pipefail
export MSYS_NO_PATHCONV=1 # Git Bash on Windows: keep container paths like /tmp as they are
cd "$(dirname "$0")/../../.."
db=study-workspace-dev-postgres-1
mkdir -p .data/demo-snapshot
docker exec "$db" pg_dump -U app -d app -Fc -f /tmp/demo.dump
docker cp "$db:/tmp/demo.dump" .data/demo-snapshot/app.dump
docker exec "$db" rm /tmp/demo.dump
rm -rf .data/demo-snapshot/files
if [ -d apps/web/.data/files ]; then cp -r apps/web/.data/files .data/demo-snapshot/files; fi
docker exec -i "$db" psql -U app -d app -At <<'SQL'
SELECT 'Saved: ' || (SELECT count(*) FROM sources) || ' notes and PDFs, '
  || (SELECT count(*) FROM items) || ' questions, '
  || (SELECT count(*) FROM review_log) || ' answers.';
SQL
