# Demo walkthrough: Anurag (you drive the laptop)

> **Presentation:** Saturday 2 January 2027, about 10 minutes, from your laptop on `localhost`.
> **Your part:** minutes 1–8, every click in the app. Vaibhav opens with the problem, presents the
> evaluation page and closes with what's next ([walkthrough-vaibhav.md](walkthrough-vaibhav.md)).
> **Checked:** every step below was run end to end on 1 January, and the timings are from that run.

## The story on one page

| Min  | Who     | Window          | What the faculty sees                                                            |
| ---- | ------- | --------------- | -------------------------------------------------------------------------------- |
| 0–1  | Vaibhav | Slides          | The problem: flashcard apps can't tell a lucky guess from real knowledge         |
| 1–3  | Anurag  | 1 · New Student | A note becomes 3 questions in about 11 s, live                                   |
| 3–4  | Anurag  | 1 · New Student | A lecture PDF becomes 5 questions in about 11 s, each citing its page            |
| 4–6  | Anurag  | 1 · New Student | Confidence first → a "Sure" wrong answer → Misconception → Explain from my notes |
| 6–7  | Anurag  | 2 · Demo        | Progress: calibration, memory per note, misconceptions, 3 months of history      |
| 7–8  | Anurag  | 2 · Demo        | Exam mode: pick a date → forecast and a daily plan                               |
| 8–9  | Vaibhav | 2 · Demo        | Evaluation: FSRS-6 against SM-2 on 20 simulated students                         |
| 9–10 | Vaibhav | Slides          | What's next: the semester study, the concept graph, three papers                 |

**Why two browser windows.** The daily plan serves misconception retests first, then due reviews,
then new questions. The demo student has 74 reviews due, so a question made live would only show up
after about 34 other questions. A brand-new account is in "cold start" and gets its new questions
straight away. So the live part runs as a new student, and the history part runs as the demo student.

| Window                         | Account                  | Password         | Used for                    |
| ------------------------------ | ------------------------ | ---------------- | --------------------------- |
| 1 · normal window              | `student@demo.invalid`   | `retently-demo`  | Note, PDF, review (live)    |
| 2 · InPrivate/incognito window | `demo@synthetic.invalid` | `synthetic-demo` | Progress, exams, evaluation |

Both accounts exist only in your local database and are saved in the demo snapshot.

---

## 1. Before the demo

### Once, tonight after the rehearsals

1. Fix the stray line break in [development-plan.md](../development-plan.md) line 12 ("Janua / ry"), so
   `npm run check` is clean.
2. After your **last** rehearsal run `bash packages/docs/demo/restore-demo.sh` (see §4), so tomorrow
   starts fresh.
3. Charge the laptop. Keep a phone hotspot ready: question generation and "Explain from my notes"
   call Gemini, so they need the internet.

### On the day, 30 minutes before

1. Start Docker Desktop. Then, from the repo root:

   ```bash
   npm run infra:up     # Postgres and RabbitMQ
   npm run dev          # web on :3000, realtime on :4000, the worker
   ```

2. Open <http://localhost:3000/api/health>. It must show `"status":"ok"`.
3. **Window 1** (normal): sign in as `student@demo.invalid`. The Notes page is empty, as it should be.
4. **Window 2** (InPrivate): sign in as `demo@synthetic.invalid`. Open **Evaluation** once, so it is
   compiled and opens instantly on stage.
5. In both windows:
   - Switch to **light mode** (the sun button, top right). Dark themes wash out on projectors.
   - Set the browser zoom to **125%**, so the back row can read.
   - Close the round **"N · 1 Insight"** badge at the bottom left (its ×). It's a Next.js
     development badge, not part of the app.
6. Open the folder `packages/docs/demo/files/` in Explorer. It holds the two files you upload:
   `live-note.md` and `OS Lecture 3 - CPU Scheduling.pdf`.
7. Have the backup video ready to play, in case the app or the internet fails.

---

## 2. The script, click by click

### Minutes 1–3 · A note becomes questions (window 1)

| Do                                                                                                   | Say                                                                                                                                                                                                                                                                        |
| ---------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Notes → New note**                                                                                 | "A student starts with their own notes. This is a new student with nothing yet."                                                                                                                                                                                           |
| Title: `Compilers — From Source Code to Machine Code`                                                |                                                                                                                                                                                                                                                                            |
| **Import file** → `live-note.md`. Three sections appear: lexical analysis, parsing, code generation. | "They can type, paste, or import a file."                                                                                                                                                                                                                                  |
| **Generate questions**. Wait for "Made 3 new questions" (about 11 s).                                | While it runs: "The note is split into passages, one per section. A background worker asks the LLM for one multiple-choice question per passage, and the page updates live when it's done. The LLM only writes questions. It never decides what the student sees or when." |

### Minutes 3–4 · A lecture PDF (window 1)

| Do                                                                                 | Say                                                                                                                           |
| ---------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| **Notes → Upload PDF** → `OS Lecture 3 - CPU Scheduling.pdf`                       | "Most of your course material arrives as slides or PDFs."                                                                     |
| The PDF page opens. Scroll to **What Retently read**: the text of each of 6 pages. | "We read the text of every page and keep the page number with it."                                                            |
| **Generate questions**. Wait for "Made 5 new questions" (about 11 s).              | "Five questions from six pages: the title slide has nothing to ask about, so it's skipped. Each question remembers its page." |

### Minutes 4–6 · Confidence first, and a confident mistake (window 1)

| Do                                                                                                                                                                                            | Say                                                                                                                                                                                                                                        |
| --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **Review**. The first card says **New**, with "How sure are you?" and no options yet.                                                                                                         | "Before the options appear, the student says how sure they are. That's the core idea: a lucky guess and real knowledge look the same in a normal flashcard app. Here they don't."                                                          |
| Click **Sure**. The options appear.                                                                                                                                                           |                                                                                                                                                                                                                                            |
| **Pick an answer you know is wrong.** The PDF questions come first. In the rehearsal the first one was about first come, first served, and "runs short processes before long ones" was wrong. | "I'll be a confident student who's wrong."                                                                                                                                                                                                 |
| The result says **Misconception**: "You were sure it was …, but the answer is …". Below it, the passage, cited as **"OS Lecture 3 - CPU Scheduling, page 3"**.                                | "Sure and wrong is the most dangerous state: the student doesn't know they don't know. Retently calls it a misconception, shows the exact passage and page, and brings it back **tomorrow**. Look at the last line: next review tomorrow." |
| Click **Explain from my notes**. It answers in about 2 s.                                                                                                                                     | "This explanation is written only from the student's own notes. The quote is checked word for word against the notes. If the notes don't cover it, it says so instead of guessing."                                                        |
| **Next question**. Answer one with **Think so** and get it right.                                                                                                                             | "Confidence and correctness together drive the scheduler, FSRS-6, which decides when each question comes back."                                                                                                                            |
| Optional, 15 s: **Progress** in window 1 now shows **Open misconceptions: 1** with the question listed.                                                                                       | "And the mistake is already tracked."                                                                                                                                                                                                      |

**If the first card isn't a PDF question:** it doesn't matter. Read it, click **Sure** and pick any
option you know is wrong. Every question cites its note.

### Minutes 6–7 · Progress, with months of history (window 2)

Switch to window 2. Say: "A new student has no history, so here is a simulated student with three
months of it: 544 answers."

| Do / point at                                                                                                                                                  | Say                                                                                                                                                                  |
| -------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Progress**. The top row: answers in 90 days (544), accuracy (85%), day streak, open misconceptions.                                                          |                                                                                                                                                                      |
| **Confidence vs. accuracy**: "Sure" is 87% right against a 90% target (**Well calibrated**); "Think so" is 75% against 60% (**Under-confident by 15 points**). | "This is calibration: when the student says Sure, are they really right 90% of the time? This one is under-confident on Think so: they know more than they believe." |
| **Topic mastery**: estimated recall today for each note.                                                                                                       | "Memory per note, from the scheduler's model, not from a raw score."                                                                                                 |
| **Misconceptions**: each with **Explain from my notes**.                                                                                                       | "Every Sure-and-wrong answer waits here until it's fixed."                                                                                                           |

### Minutes 7–8 · Exam mode (window 2)

| Do                                                                                                                                                                                             | Say                                                                                                                                                       |
| ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Exams → Plan for an exam**                                                                                                                                                                   | "Students don't study for 'some day'. They study for an exam."                                                                                            |
| **In 2 weeks**; tick **Physics — SI units**, **Chemistry — Element symbols**, **Computing — Common acronyms**; leave the target at 90%                                                         | "The exam covers three notes."                                                                                                                            |
| **Save and see the forecast**. **Wait 2 seconds**: the three dials animate from 0.                                                                                                             |                                                                                                                                                           |
| Point at the headline, "On track: 57/57 items should be at 90%", then at the dials: **39%** if you stop now, **99%** with the plan. Then **4** reviews needed a day, and the daily plan chart. | "If the student stops now, only 39% of the questions would still be remembered well on the day. Four reviews a day, about two minutes, gets them to 99%." |

Then hand over: "Vaibhav will show how we know the scheduler's predictions are any good." Click
**Evaluation** in window 2 for him.

---

## 3. If something goes wrong

| Problem                                | What to do                                                                                                                                                                                          |
| -------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| "Generating…" runs past 40 s           | Reload the page once; the questions are usually already there. Still nothing: say "the LLM is slow today", open the **Operating Systems** note in window 2 (its 7 questions are made) and carry on. |
| No internet or Gemini is down          | Skip to window 2. Progress, exams and evaluation need no internet. Say that generation needs the LLM, then show the backup video for minutes 1–6.                                                   |
| "Explain from my notes" shows an error | Say it needs the LLM and move on. It's a nice-to-have in the story.                                                                                                                                 |
| The first review card isn't new        | Window 1 is probably signed in as the demo student. Check the initial on the round account button (top right): it should be **N**.                                                                  |
| A page shows an error or the app stops | In the terminal, stop with Ctrl+C and run `npm run dev` again (about 20 s). Meanwhile Vaibhav can talk over the evaluation slide.                                                                   |
| Running late at minute 6               | Skip exam mode. Go straight to Progress, then the evaluation.                                                                                                                                       |

---

## 4. Rehearsing without using up the demo

Every rehearsal changes the accounts: it adds notes and answers, and it turns new questions into
reviewed ones. So the local database is saved, and put back after each run.

```bash
bash packages/docs/demo/save-demo.sh      # done on 1 Jan: both accounts, 544 demo answers, no live content
bash packages/docs/demo/restore-demo.sh   # after each rehearsal: back to that moment, in about 8 s
```

- The snapshot is in `.data/demo-snapshot/` (gitignored, because it holds password hashes). Never
  commit it.
- You can leave `npm run dev` running during a restore. Afterwards, sign in again in both windows.
- **Don't run `save-demo.sh` after a rehearsal**, or the rehearsal becomes the new starting point.
- **Don't use `reset-demo.sh`.** It deletes every answer of the account, which would empty the
  Progress page.

---

## 5. Questions the faculty may ask you

**"How do you stop the AI from making up questions?"**
Each question is written from one passage, and the passage is stored with it. The student sees that
passage after answering, with the note title and, for a PDF, the page. The explanation quote is
checked word for word against the notes. And the LLM never decides the schedule: FSRS-6, a fixed
formula, does.

**"What if the student's notes are wrong?"**
Then the question is wrong too: Retently tests what the student wrote. That's also why the course
material from your classes matters: a shared bank of questions from your slides, beside their own
notes.

**"Can it read handwritten notes or scanned PDFs?"**
Not yet, only PDFs with real text. A scanned PDF gets a clear message: "This PDF has no text to
read. Scanned or handwritten PDFs aren't supported yet." Reading handwriting with a vision model is
planned for the spring (P4 in the development plan).

**"Why ask for confidence before the options?"**
Once the options are visible, the student can recognise the answer instead of recalling it, and
their confidence follows what they see. Asking first captures what they actually know. As far as we
found, nobody has tested whether _before_ matters, and that's Paper 1.

**"What does it cost to run?"**
Questions are made with Gemini 3.5 Flash Lite: about 1–2 s per question. Each question is made once
and stored, so reviewing costs nothing.

**"Where is the data kept?"**
In our own Postgres database, one account per student. Today's demo runs on this laptop. For the
semester it runs on our server, with backups and a security check before students join.
