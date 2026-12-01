## Synthetic students + `npm run db:seed`

Revision engine, Phase 3 (09-evaluation.md §5). This gives the engine weeks of realistic review history before real users exist. Simulated students with a hidden, known memory are run through the **production** engine under an injected clock:

- `getOrCreateSession()` builds each day's plan at the simulated time;
- `nextInSession()` gives the entries in order;
- every answer goes through `recordReview()`, and exams through `createExam()`.

No grading, scheduling or ranking logic is copied, and no LLM is called.

### Try it

```sh
npm run db:seed -- --quick     # 3 students, 14 days, ~15 s
npm run db:seed                # 20 students, 60 days, ~3 min
npm run db:seed -- --reset     # remove the synthetic cohort only
```

Then sign in as **`demo@synthetic.invalid` / `synthetic-demo`** and open `/review` and `/exams`.

It refuses any database host other than localhost without `--allow-remote`. It refuses to create the demo sign-in when `NODE_ENV=production` (seed with `--no-demo` there). Every run replaces the synthetic cohort and touches no one else.

### What changed

- **`eval/` (new workspace, `@repo/eval`).** `eval/synth` holds the question bank, the student model, the simulator, the truth sidecar (JSONL in the gitignored `eval/out/`) and the CLI. Every constant is in `synth/config.ts` with its source. Design notes and the decisions SS-1..SS-9 are in `eval/README.md`.
- **`packages/db` (jointly owned, additive export only).** It adds `syntheticUsers()`, `realUsers()` and `isSyntheticEmail()`; the marker is the `@synthetic.invalid` email domain. Analytics, evaluation and exports should use `realUsers()` by default. There is no schema change, no migration and no contract change.
- **CI.** The E2E job runs `npm run db:seed -- --quick` before Playwright. The quick cohort also runs inside the normal integration job, through the `eval` workspace's `test:integration`.
- **E2E.** `apps/web/e2e/synthetic.e2e.mts` signs in as the demo student and checks that `/review` serves a question and `/exams` shows a forecast.
- **Docs.** The packages/docs README, build plan and task list no longer say `db:seed` is missing.

### One deviation from 09 §5.2

Confidence now cuts at u > 2.2 (Sure) and u > 0.4 (Think so), instead of 1.2 / −0.4. At the engine's 0.9 target, recall at a review is mostly 0.85–0.95. With the spec's cut-offs, over- and under-confident students came out at 100 % and 98 % Sure, so no bias could ever be measured (V4).

### Tests

- `npm run check` is green.
- eval unit tests: 37/37. They cover the RNG, the bank (every MCQ passes `mcqItemSchema`), students, the truth models, the answer model and the safety checks.
- eval integration tests: 25/25. They seed the quick cohort twice into a throwaway database and check:
  - every answer went through `recordReview()`, every session through the session builder, and `llm_usage` stays empty;
  - V6: `checkCardState` (I2 + I4) finds no mismatch;
  - V7: identical rows and an identical sidecar across the two runs;
  - the statistical shape and honest timestamps;
  - the exam forecast and countdowns;
  - a non-localhost database and production are refused before anything is written;
  - `--reset` removes only synthetic rows, and a real user stays untouched.
- Playwright smoke test: passes.
