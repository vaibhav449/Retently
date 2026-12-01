#!/usr/bin/env bash
# Demo only (not part of the repo): forgets an account's answers, so its questions are new again
# on /review. Use it after a practice run. The questions themselves stay.
# Usage: bash reset-demo.sh you@example.com
set -euo pipefail
email="${1:?usage: reset-demo.sh EMAIL}"
docker exec -i study-workspace-dev-postgres-1 psql -U app -d app -q -v ON_ERROR_STOP=1 -v email="$email" <<'SQL'
\set VERBOSITY terse
SELECT (SELECT id FROM users WHERE email = :'email') AS uid \gset
\if :{?uid}
  WITH logs AS (DELETE FROM review_log WHERE user_id = :'uid' RETURNING 1),
       cards AS (DELETE FROM card_state WHERE user_id = :'uid' RETURNING 1)
  SELECT (SELECT count(*) FROM logs) AS answers_removed, (SELECT count(*) FROM cards) AS cards_reset;
\else
  \echo No account with that email.
\endif
SQL
