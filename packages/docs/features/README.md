# Feature requirements and plans

Each folder holds the brief (`REQUIREMENTS.md`) and the implementation plan (`IMPLEMENTATION_PLAN.md`) used to build one feature, written before the code. They are kept as design records. Where a plan and the code differ, the code and the decision log ([revision-engine/11-decisions.md](../revision-engine/11-decisions.md)) are right: every choice a plan left open was settled when its subtask was built.

These files began as local notes in a gitignored `docs/` folder and were moved here on 2026-11-29. Lines saying that `docs/` is gitignored, or that a file is "local only", describe where they lived when they were written.

| Feature                                                                                                      | Files       | Status                                                                  |
| ------------------------------------------------------------------------------------------------------------ | ----------- | ----------------------------------------------------------------------- |
| [VS1: misconception override and latency-relative grading](vs1-misconception-latency/IMPLEMENTATION_PLAN.md) | plan        | Merged (#23)                                                            |
| [Daily queue: ranker, time budget, persisted session](queue-ranker/IMPLEMENTATION_PLAN.md)                   | brief, plan | Merged (#25)                                                            |
| [Background question generation through the queue](background-generation/IMPLEMENTATION_PLAN.md)             | brief, plan | Merged (#24)                                                            |
| [Exam mode: exam date, exam-aware queue, forecast](exam-mode/IMPLEMENTATION_PLAN.md)                         | brief, plan | Merged (#26, #27)                                                       |
| [Synthetic students and `npm run db:seed`](synthetic-students/REQUIREMENTS.md)                               | brief       | Merged (#28)                                                            |
| [Analytics endpoints and the calibration-curve panel](analytics/REQUIREMENTS.md)                             | brief       | Next; not started                                                       |
| [Quiz duel: friend duels, discussion room, opponent search](quiz-duel/IMPLEMENTATION_PLAN.md)                | plan        | Built on a branch; not merged. Matching by meaning waits for embeddings |
| [Peer matching and chat](peer-matching/implementation.md)                                                    | proposal    | Proposal; after the core engine                                         |

Some folders also keep the pull-request descriptions written for these features (`PR.md`, `PR_DESCRIPTION.md`), and [revision-contracts/PR.md](revision-contracts/PR.md) holds the proposal for the shared database and contract changes behind the review API. [vs1-misconception-latency/EXECUTION_PROMPT.md](vs1-misconception-latency/EXECUTION_PROMPT.md) is the self-contained prompt that VS1 was built from.

The engine-wide specification these plans build on is in [revision-engine/](../revision-engine/README.md).
