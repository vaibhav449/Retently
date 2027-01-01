# Demo content

Four computer-science notes for the demo account, adapted from English Wikipedia (CC BY-SA 4.0). Each
`##` section is about 70–100 words, so the chunker makes one passage, and so one question, per section.
The `## Source` line is too short to become a question.

| Note                                                  | Sections | Questions |
| ----------------------------------------------------- | -------- | --------- |
| [Operating systems](notes/operating-systems.md)       | 7        | 7         |
| [Computer networks](notes/computer-networks.md)       | 6        | 6         |
| [Databases](notes/databases.md)                       | 6        | 6         |
| [Algorithms and data structures](notes/algorithms.md) | 7        | 7         |

To load one: sign in as `demo@synthetic.invalid`, **Notes → New note**, type the title (the file's
first line), **Import file**, then **Generate questions**. Each note takes 10–25 seconds.

Review serves new questions from the newest note first, so the CS questions come before the older
seeded ones.

## The presentation (2 January 2027)

- [walkthrough-anurag.md](walkthrough-anurag.md): the click-by-click script for whoever drives the
  laptop, the set-up, what to do when something fails, and the faculty's likely questions.
- [walkthrough-vaibhav.md](walkthrough-vaibhav.md): what changed in the last week, the opening, the
  evaluation segment, what's next, and the backup video.
- `files/`: the note and the lecture PDF uploaded live.
- `save-demo.sh` / `restore-demo.sh`: save the local database before rehearsing, and put it back
  after each run. Don't use `reset-demo.sh` for this: it deletes every answer of the account.
