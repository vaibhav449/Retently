#!/usr/bin/env bash
# Demo only (not part of the repo): gives an existing account three MCQs from one biology note,
# so /review has something to ask until question generation lands.
# Usage: bash seed-demo.sh you@example.com
set -euo pipefail
email="${1:?usage: seed-demo.sh EMAIL}"
docker exec -i study-workspace-dev-postgres-1 psql -U app -d app -q -v ON_ERROR_STOP=1 -v email="$email" <<'SQL'
\set VERBOSITY terse
SELECT set_config('demo.email', :'email', false) \gset
DO $$
DECLARE
  uid text;
  src uuid := gen_random_uuid();
  q record;
  chunk uuid;
  right_id uuid;
BEGIN
  SELECT id INTO uid FROM users WHERE email = current_setting('demo.email');
  IF uid IS NULL THEN
    RAISE EXCEPTION 'No account with email %. Sign up first.', current_setting('demo.email');
  END IF;
  INSERT INTO sources (id, owner_id, kind, title) VALUES (src, uid, 'note', 'Biology — Cell structure');
  FOR q IN SELECT * FROM (VALUES
    ('Mitochondria are the site of aerobic respiration and make most of the cell''s ATP.',
     'Which organelle is the site of aerobic respiration?', 'Mitochondrion',
     ARRAY['Ribosome', 'Golgi apparatus', 'Lysosome']),
    ('Ribosomes read messenger RNA and join amino acids into proteins.',
     'Which organelle builds proteins from messenger RNA?', 'Ribosome',
     ARRAY['Mitochondrion', 'Nucleus', 'Vacuole']),
    ('Lysosomes hold digestive enzymes that break down worn-out parts of the cell.',
     'Which organelle breaks down worn-out parts of the cell?', 'Lysosome',
     ARRAY['Golgi apparatus', 'Chloroplast', 'Ribosome'])
  ) AS t(note, prompt, answer, wrong)
  LOOP
    chunk := gen_random_uuid();
    right_id := gen_random_uuid();
    INSERT INTO chunks (id, source_id, block_ids, text, content_hash)
    VALUES (chunk, src, ARRAY['blk_' || substr(md5(q.note), 1, 6)], q.note, md5(q.note));
    INSERT INTO items (id, source_chunk_id, type, prompt, answer, options, answer_option_id)
    VALUES (
      gen_random_uuid(), chunk, 'mcq', q.prompt, q.answer,
      jsonb_build_array(jsonb_build_object('id', right_id, 'text', q.answer))
        || (SELECT jsonb_agg(jsonb_build_object('id', gen_random_uuid(), 'text', w)) FROM unnest(q.wrong) AS w),
      right_id
    );
  END LOOP;
  RAISE NOTICE 'Added 3 questions for %', current_setting('demo.email');
END $$;
SQL
