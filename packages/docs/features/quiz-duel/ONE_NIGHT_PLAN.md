# Quiz duel: finishing it in one night

Written 1 January 2027, 21:00. This covers only what is left. The design is in [IMPLEMENTATION_PLAN.md](IMPLEMENTATION_PLAN.md).

## Where we stand

Updated the same night. All six steps are done, and two students played it from sign-up to chat in visible browser windows. What is left is the merge.

| Step | State                                                                                                                                                                                       |
| ---- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1    | Done                                                                                                                                                                                        |
| 2    | Done: Anurag's "Ask my notes" and two-pass note check are in the branch                                                                                                                     |
| 3    | Done. Measured again on 56 topics: 31 of 31 same-topic pairs found, 1 wrong match in 1,509                                                                                                  |
| 4    | Done with three test accounts and the real models: "process scheduling" found "CPU scheduling" with "Similar notes", the questions were ready in 43 seconds, and the two played and chatted |
| 5    | Done: all 19 browser tests pass. Testing everything again also turned up pages too wide for phones, which `master` has too, and a reload loop in `npm run dev`; both are fixed here         |
| 6    | The branch is pushed, and the pull request text is in [PR.md](PR.md). Not merged                                                                                                            |

**At the end of the night:** a student who searches for "process scheduling" is offered someone waiting on "CPU scheduling", the person with the most similar note comes first, and a pull request is ready to merge.

## Three rules for tonight

1. **Nothing is merged into `master` before the presentation.** The demo runs on Anurag's laptop from `master`. Opening a pull request is safe; merging it is not.
2. **Save before merging.** Uncommitted files can be lost in a bad merge.
3. **Stop after step 4 if it gets late.** After step 4 the feature works. Steps 5 and 6 can wait until after the demo.

## The steps

The times are for Claude writing the code and running the tests. Your own checking comes on top.

| Step | What                                          | Time   | Done when                                                                      |
| ---- | --------------------------------------------- | ------ | ------------------------------------------------------------------------------ |
| 1    | Save the work, and back up the local database | 5 min  | There is a local commit and a database dump                                    |
| 2    | Bring in Anurag's work                        | 15 min | Lint, types, unit and integration tests pass                                   |
| 3    | Match by meaning                              | 30 min | The new tests below pass                                                       |
| 4    | Play it for real with three students          | 15 min | "process scheduling" finds "CPU scheduling", and the duel is played to the end |
| 5    | Repair the nine outdated browser tests        | 20 min | The whole browser suite passes                                                 |
| 6    | Update the docs, push, open the pull request  | 10 min | CI is green                                                                    |

### Step 1: save

- Commit on `feat/quiz-duel`, locally only. Git can't merge safely into 74 uncommitted files and folders.
- Dump the local database to a file outside the repo.

### Step 2: bring in Anurag's work

We tried this merge in a separate copy. Nine files conflict, and in almost all of them the answer is "keep both sides":

| File                                       | What to do                                                                                                                        |
| ------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------- |
| `packages/llm/src/models.ts`               | Keep both lists of features. `defaultModel()` needs both rules: OpenAI for duels, and the strong Google key for the note check    |
| `packages/llm/src/generate.ts`             | **The only real clash.** Anurag turned off retries for every call with a time limit. Add a `retries` option, and set it for duels |
| `packages/llm/src/prices.ts`               | Keep both                                                                                                                         |
| `packages/llm/src/models.test.ts`          | Keep both sets of tests                                                                                                           |
| `packages/llm/src/generate.int.test.ts`    | Keep both tests                                                                                                                   |
| `packages/db/prisma/schema.prisma`         | Keep our duel relations and Anurag's `passages`                                                                                   |
| `apps/worker/src/index.ts`                 | Keep both consumers, and pass `embeddingModel` to the ingest one. Without it "Ask my notes" silently loses its head start         |
| `apps/worker/package.json`, `.env.example` | Keep both                                                                                                                         |

Then run `npm install` and `npm run db:migrate`. Anurag's migration has an earlier date than our three, which are already applied here, so check that it really ran: the `passages` table must exist.

### Step 3: match by meaning

**What we measured tonight** with `gemini-embedding-2` on 38 topics from six subjects (22 same-topic pairs, 681 other pairs):

| Text sent to the model                            | Limit    | Same topics found | Wrong matches |
| ------------------------------------------------- | -------- | ----------------- | ------------- |
| The topic alone                                   | 0.80     | 18 of 22          | 0             |
| **`task: sentence similarity \| query: <topic>`** | **0.86** | **21 of 22**      | **1**         |

The one wrong match was "binary search trees" with "BFS and DFS"; the one it missed was "dynamic programming" with "DP". We chose 0.86 on these same pairs, so real topics will give more mistakes. A wrong match does little harm, because the student sees the topic before joining.

**Build, in this order:**

1. **Migration:** `duel_listings` gets `topic_vector vector(768)`, `note_vector vector(768)` and `embedding_model`, all allowed to be empty.
2. **`packages/llm`:** a small `similarityText()` next to Anurag's `queryText()`, holding the sentence-similarity form.
3. **Before the lock:** one `embedTexts()` call for the topic and, if a note is picked, its title, headings and opening text. It must happen before the database transaction starts, because nobody else can list a duel while that lock is held.
4. **`compareAll()`:** two topics are the same when the text is equal **or** the similarity is at least 0.86. Notes get a similarity number. Vectors from a different model are ignored.
5. **Ranking:** already uses both values. Open duels change from "longest wait first" to "closest topic first".
6. **The card:** shows "Similar notes" when the two notes are close. The number itself and the vectors never leave the server.
7. **If the embedding call fails,** times out or the budget is spent, search goes on with equal text, as it does today.

**Tests to write:**

- "process scheduling" finds "CPU scheduling", and "deadlocks" does not.
- A failed embedding call still finds the same text.
- The person with the closer note comes first.
- A vector from another model is ignored.
- Two students who search at the same moment in different words: one is offered the other's duel.
- No API reply contains a vector or a similarity number.

These use made-up vectors, so they need no key and run in CI.

### Step 4: play it for real

Web, worker and realtime running, three browser windows:

1. Student A waits on "CPU scheduling" with an operating systems note.
2. Student B waits on "deadlocks".
3. Student C searches for "process scheduling" with a similar note, and must be offered A, not B.
4. C joins, both play, one invites the other to the discussion room, and they chat.
5. Check the same on a 360 px screen.

### Step 5: the nine browser tests

Nine tests (notes, generate and review) have failed on `master` since the redesign, because they look for texts and buttons that changed. Nobody has fixed them yet, so the pull request can't be green without this. Only the tests change, not the app.

### Step 6: the pull request

- Say in it which shared files changed (§12 of the plan), and that `LLM_API_KEY` is new and optional.
- Anurag reviews it after the presentation.

## Not possible tonight

- **Putting it online.** There is no server yet. Duels work on a laptop; two people on different networks can't play until staging exists.
- **Proof that matching works for real students.** That needs about 150 pairs of topics that students really typed.

## What we need from you

1. **Permission to commit locally.** Given.
2. **Ten minutes at step 4,** to play a duel yourself and say what feels wrong. Still open.
3. **Permission to push and open the pull request** at step 6. Given. Merging waits until after the presentation.
