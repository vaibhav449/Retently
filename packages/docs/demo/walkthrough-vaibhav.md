# Demo walkthrough: Vaibhav (opening, evaluation, what's next)

> **Presentation:** Saturday 2 January 2027, about 10 minutes, run from Anurag's laptop on
> `localhost`.
> **Your part:** minute 0–1 (the problem), 8–9 (the evaluation page) and 9–10 (what's next), plus
> the faculty's questions on the evaluation and the study. Anurag drives the app for minutes 1–8
> ([walkthrough-anurag.md](walkthrough-anurag.md)).
> **Everything below is on `master`** and was run end to end on 1 January.

## 1. What changed while you were away

Four PRs went into `master` between 30 December and 1 January.

| PR  | What it did                                                                                                                                                                                                   |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| #35 | **Faster question generation.** `item_generation` now uses `gemini-3.5-flash-lite`: 1–2 s per question instead of 135–164 s with Flash. A note of 3–7 sections takes 10–25 s.                                 |
| #36 | **The evaluation page**, `/evaluation`, built on your `eval:compare`. `npm run eval:snapshot` writes a 1,000-resample report to `apps/web/content/evaluation/fsrs-vs-sm2.json`, and the page reads that file. |
| #37 | **PDF import.** Upload a typed PDF; its text is stored per page, the chunks never cross a page, and each question cites "title, page N". Scanned PDFs get a clear refusal. New table `pdf_pages`.             |
| #38 | **Demo content.** Four CS notes (adapted from Wikipedia, CC BY-SA 4.0) in `packages/docs/demo/notes/`, loaded into the demo account: 26 questions, all checked by hand.                                       |

**New on 1 January: the mistake finder.** "Check my notes" reads a note or PDF for factual mistakes
and offers a correction for each; the student chooses Fix it or Ignore. The engine is
`packages/ingest/src/check.ts`, with two new tables, so run `npm run db:migrate` after pulling.

Also set up for the demo, all in `packages/docs/demo/`:

- `files/note-with-mistakes.md` and `files/OS Lecture 3 - CPU Scheduling.pdf`: what Anurag uploads on stage.
- `save-demo.sh` and `restore-demo.sh`: save the whole local database, and put it back after each
  rehearsal in about 8 s.
- A second local account, `student@demo.invalid`, with nothing in it. The demo student has 74 reviews
  due, and the daily plan serves due reviews before new questions, so the live part runs as a new
  student (in "cold start", so new questions come first). Progress, exams and evaluation run as the
  demo student, who has 3 months of simulated history.

---

## 2. Your script

### Minute 0–1 · The problem (slides)

Say it in your own words. The points:

1. Students revise by rereading, or with flashcards. A flashcard app only sees right or wrong.
2. It can't tell a **lucky guess** from real knowledge. It also can't tell a student who knows they
   don't know from one who is **sure and wrong**, and the second is the dangerous one.
3. Retently asks **how sure you are before showing the options**, makes the questions from the
   student's own notes, and schedules reviews with FSRS-6, a modern memory model.
4. "Anurag will show it on a new student."

### Minutes 8–9 · The evaluation page (window 2, on `/evaluation`)

Anurag hands over with the page already open. Walk down it:

| Point at                                                                                                                                                        | Say                                                                                                                                                                                                                                                 |
| --------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| The headline: **"FSRS-6 predicts recall better than SM-2."**                                                                                                    | "Before every answer, a scheduler effectively predicts the chance the student gets it right. If the prediction is good, the schedule is good. So we scored the predictions."                                                                        |
| The four tiles: FSRS-6 log loss **0.466**, SM-2 **0.584**, difference **−0.118** (95% interval −0.163 to −0.085), **20** simulated students, **10,499** answers | "Log loss measures how surprised a model is by what actually happened, so lower is better. FSRS-6 is lower, and the whole 95% interval is below zero, so the difference isn't luck. The interval comes from resampling whole students 1,000 times." |
| The log-loss chart: the dots with their intervals, for all students and for each group                                                                          | "The grey dots are two references: always guessing the average, and the hidden truth. We can only show the hidden truth because the students are simulated."                                                                                        |
| The calibration chart                                                                                                                                           | "When a model says 80%, are students right 80% of the time? The diagonal is perfect. FSRS-6 stays closer to it. SM-2 is even backwards at the top: when it is most confident, students are right less often."                                       |
| **What this shows, and what it doesn't**                                                                                                                        | Read the honest points (next table). This is what the faculty will respect most.                                                                                                                                                                    |

The honest points, as the page says them:

| Group                                                                 | Result                                                                                                                                                     |
| --------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 16 students who forget the way FSRS assumes                           | FSRS-6 beats SM-2 (0.306 against 0.396) and beats always guessing the average (0.306 against 0.317). It closes 23% of the gap to the hidden truth (0.267). |
| 4 students who forget on a half-life curve, which FSRS doesn't assume | FSRS-6 still beats SM-2 (0.730 against 0.895), **but does worse than always guessing the average (0.648)**.                                                |
| All of it                                                             | **These are simulated students, not real ones**, and FSRS-6 runs with its **default parameters**: it hasn't learnt anything about each student yet.        |

Close with: "So FSRS-6 is clearly better than the classic SM-2. It is not yet much better than a
simple baseline when memory doesn't follow its assumptions. That is exactly why we need real
students, and why fitting the model to each student is our next step."

### Minutes 9–10 · What's next (slides)

From [development-plan.md](../development-plan.md):

1. **The semester study.** Our faculty advisor's students use Retently from **S-day, Monday
   18 January 2027**, on the courses taught January to May. Their answers feed three papers.
2. **Paper 1:** does asking confidence _before_ the options improve recall prediction? It needs no
   new features, because the app already collects this. Preprint target: June 2027.
3. **Paper 2:** a dataset: confidence before the options, the wrong option chosen, a prerequisite
   graph and months of forgetting. Target: LAK or an EDM poster.
4. **Paper 3:** a randomised early retest for "Sure and wrong" answers, from 15 February, with a
   delayed retention test before the end-semester exams. Target: EDM or AIED 2028.
5. **The concept graph** (P2, from 18 January): concepts and prerequisites from the course material,
   so Retently can say _what to learn next_, not only _what to review_.
6. **What we need from the faculty:** the course material and syllabus, the S-day date, and help
   with ethics approval, since no research export runs until approval is in.

---

## 3. Questions the faculty may ask you

**"Why simulated students? Isn't that circular?"**
It is partly circular for FSRS, which is why the page splits the students into two groups. For 16
students, memory follows FSRS's own equations with their own parameters, so FSRS is favoured. For 4,
memory follows a half-life curve FSRS doesn't assume, and there FSRS loses to the constant baseline.
We show both. Simulation is for checking that the pipeline and the metrics work. The claims come
from real students.

**"How does SM-2 give a probability at all?"**
It doesn't. We use the proxy defined in `packages/scheduler`: recall R = 0.9^(t / interval), where t
is the time since the last review. Both models then go through the same MCQ correction,
P(correct) = 1/k + (1 − 1/k)·R for k options, so a guess among 4 options still has a 25% chance.

**"What are AUC and RMSE (bins)?"**
AUC: if you take one right and one wrong answer at random, how often does the model give the right
one the higher probability? 0.5 is chance. FSRS-6 is 0.69, SM-2 is 0.43 (below chance), the hidden
truth is 0.83. RMSE (bins): group predictions into probability bins and measure how far each bin's
prediction is from its observed rate. FSRS-6 is 0.110, SM-2 is 0.162. Both are in the table at the
bottom of the page.

**"Why log loss as the headline?"**
It scores the probability itself, and punishes a confident wrong prediction hardest. That matches
what a scheduler needs: an honest chance, not only a ranking.

**"Which answers are scored?"**
Every answer except an item's first one, because before the first answer there is no history to
predict from. 20 students over 60 days (3 October to 2 December 2026), 10,499 answers, 80.8% correct.

**"Will you repeat this on real data?"**
Yes. The same `npm run eval:compare` runs on the real review log after S-day. Paper 1 adds
confidence as an input and compares the models with and without it.

---

## 4. If you want to run it yourself

You don't need to: the demo runs on Anurag's laptop. But if you present the backup, or rehearse:

```bash
git checkout master && git pull
npm ci
npm run infra:up
npm run db:migrate
npm run db:seed          # the 20 simulated students and demo@synthetic.invalid / synthetic-demo
npm run dev              # http://localhost:3000
```

Two settings catch people out:

- `apps/web/.env.local` needs `NEXT_PUBLIC_REALTIME_URL=ws://localhost:4000`. Without it, the
  browser looks for live updates on port 3000 and "Generating questions…" never finishes.
- `REALTIME_TOKEN_SECRET` must be the **same** in the root `.env` and in `apps/web/.env.local`.
  If they differ, the live connection is refused with "HTTP Authentication failed".

Your seed won't have the CS notes. To load them, follow [README.md](README.md) in this folder.

---

## 5. The backup video (your job, this afternoon)

1. On Anurag's laptop, run `bash packages/docs/demo/restore-demo.sh` first, so the run is clean.
2. Record minutes 1–9 once, following [walkthrough-anurag.md](walkthrough-anurag.md), with the
   screen at 125% zoom and in light mode. Windows: **Win + Alt + R** (Xbox Game Bar) records the
   active window; use OBS if you need both browser windows.
3. No narration is needed: on the day we talk over it.
4. Keep it on the laptop **and** on a USB stick. Check it plays offline.
5. Run `restore-demo.sh` again when you're done.
