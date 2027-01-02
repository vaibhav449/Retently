**The demo on 2 January runs from `master`.** If this is merged before it, don't pull on the demo laptop. Or pull, run `npm install` and `npm run db:migrate`, and click through the demo once.

Two students answer the same ten questions on one topic, each in their own time. Whoever gets more right wins. Afterwards either of them can invite the other to a private room to discuss the duel.

- **Invite a friend** with a link, or **find someone** who is waiting on the same topic. "Process scheduling" finds "CPU scheduling".
- The AI writes the questions: three from each player's note and four general ones, or ten general ones without notes. A second call checks every question before anyone sees it.
- Block and Report are part of the discussion room.

The design, what was built differently, and all measurements: `packages/docs/features/quiz-duel/IMPLEMENTATION_PLAN.md`.

## Anurag, please look at these shared files

| Where                                    | Change                                                                                                                                                      |
| ---------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `packages/contracts`                     | New: `duel.ts`, the `duel.generate` job, the `duel.updated` and `chat.message` events. Nothing existing changed                                             |
| `packages/db`                            | Four migrations that only add tables, and relations on `User` and `Source`                                                                                  |
| `packages/llm`: `generate.ts`            | New `retries` option. A call with `timeoutMs` still doesn't retry by default, as the note check needs                                                       |
| `packages/llm`: `models.ts`, `prices.ts` | Three duel features on OpenAI, with Gemini as the stand-in. Every other feature keeps its model                                                             |
| `packages/llm`: `embed.ts`               | `similarityText()`. Duels use `embedTexts()` and the same embedding model as the passages                                                                   |
| `packages/messaging`, `apps/worker`      | A `duels` queue and its consumer                                                                                                                            |
| `packages/ingest`                        | Exports `loadDrafts`                                                                                                                                        |
| `apps/web`: sign-in, sign-up, `proxy.ts` | `?next=`, so an invitation survives signing up. It only accepts pages of this app                                                                           |
| `apps/web`: Today, Review, navigation    | A "Your turn to duel" card, a Duels tab, a phone layout for seven tabs. `OptionButton`, `Notice` and `SegmentedProgress` moved to `components/question.tsx` |

Duel answers do **not** go through `recordReview()` and never change a student's review schedule (D-67, which replaces D-21).

## Also fixed here

- **Nine browser tests** (notes, generate, review) still looked for texts and buttons from before the redesign. Only the tests changed.
- **Today and Progress were wider than a phone screen.** Today was 762 px wide on a 360 px phone. Both now fit from 320 px, and a test checks Today.
- **Signed-in pages reloaded about twice a second after `npm run dev` was restarted.** Next's dev cache causes it: in 3 of 3 timed restarts with the cache, in none of 3 without. `next.config.ts` turns it off, so the first page after a restart compiles more slowly. Builds are not affected. Measured on this branch, not yet on `master`.

## To run it

1. `npm install` and `npm run db:migrate`.
2. Start web, worker and realtime. Without the worker, a duel stays on "Writing your questions".
3. Optional: `LLM_API_KEY`, an OpenAI key, in the root `.env.local` and in `apps/web/.env.local`. A duel then costs about $0.01 to $0.02. Without it Gemini writes the questions, and the free tier is enough for a few duels a day.

Deploy web and worker together, because of the new queue.

## Tests

- `npm run check` and all 303 integration tests pass. The migrations also ran on an empty database.
- All 19 browser tests pass on a database seeded as in CI.
- Two students in two visible Chrome windows, from sign-up to chat: one duel found by meaning with a note each (3 + 3 + 4 questions, ready in 30 seconds), and one joined with a friend's code, where a question ran out of time.
- Two runs with three students on the real models, queue and socket. They covered matching by meaning, two students who start waiting at the same moment, a refused topic, a tie decided by time, a declined invitation, messages sent while one player is offline, blocking, and a stranger who gets "not found".
- Not tested: real phones, a server, and many players at once.

## Known limits

- The limit for "same topic" comes from 56 topics that we made up: 31 of 31 same-topic pairs found, 1 wrong match in 1,509. Set it again once students have typed real ones (`npm run eval:topics`).
- "Similar notes" rests on five notes. It is only a label and never decides who can be matched.
- Next.js 16.4.2 has known security holes, none of them critical. Version 16.5.2 fixes them all. The upgrade is not part of this pull request, and should happen before the app goes on a server.
- The check of the questions is good, not perfect. A question that both players mark as wrong is taken out of the score.
