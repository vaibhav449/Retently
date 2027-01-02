# Retently UI design

How the web app looks and why: the colours, the type, the shared parts, and the React Bits block each screen follows. Read it before changing a screen; change it when a screen's design changes.

## 1. The idea in one line

**Ink for the interface, colour only for memory.** Everything you click or read is near-black on white. Colour appears only where it says something about what a student remembers, so the one green bar or red dot on a page is always worth looking at.

What follows from that, and what we don't add back:

- No gradients, glows, glass, coloured icon tiles, pills or sparkles. No colour per section.
- No giant headlines. A page title is 24px, text is 14px.
- Hairlines and a quiet grey frame make the structure. Shadows are only for things that float.
- One main (ink) button per screen or panel. Everything else is an outline or plain text.

## 2. Colour

The tokens are in `apps/web/app/globals.css`, light and dark. Use the token, never a hex.

### Interface

| Token              | Use                                                                  |
| ------------------ | -------------------------------------------------------------------- |
| `background`       | The page and the white sheets inside panels                          |
| `muted`            | The grey frame: panels, the sidebar, the right half of sign-in       |
| `card`             | Controls: buttons, fields, answer options                            |
| `foreground`       | Ink: text, main buttons, selected controls, bars without a state     |
| `muted-foreground` | Second ink: labels and descriptions                                  |
| `border`, `input`  | Hairlines, and the stronger line around a control                    |
| `accent`           | The fill under the pointer and behind the current page in the menu   |
| `destructive`      | Errors and deleting. Close to `misconception`, but never used for it |

### Memory states: the same meaning on every screen

| State         | Token           | Colour        | Meaning                                      |
| ------------- | --------------- | ------------- | -------------------------------------------- |
| Solid         | `solid`         | green         | Recall 90% or more; also right, and done     |
| Steady        | `steady`        | lighter green | 75 to 90%                                    |
| Fading        | `fading`        | amber         | Under 75%, due soon; also wrong but not sure |
| Misconception | `misconception` | red           | Sure and wrong                               |
| New           | `fresh`         | grey          | Never reviewed                               |

- A state colour is a **mark**: a dot, a bar, an icon or a border. The word next to it is in ink. `StateLabel` does both.
- The heatmap uses one green, lightest to darkest (`heat-1` to `heat-4`).
- On Evaluation, FSRS-6 is the green (`viz-fsrs`) and SM-2 is grey (`viz-sm2`): ours against what it replaces.
- The states and the heatmap pass the colour-blindness and contrast checks in both themes. Run the check again before changing one of them.

## 3. Type

IBM Plex Sans, for everything. Its I, l and 1 look different from each other, which matters in questions about code and formulas.

| Size      | Use                                                                              |
| --------- | -------------------------------------------------------------------------------- |
| 24px, 600 | Page titles, and the sentence that leads a page (30px on Today and after a duel) |
| 14px      | Text, controls, panel titles (500)                                               |
| 13px      | Hints, footnotes, legends                                                        |
| 16px      | The note editor, and fields on a phone (iOS zooms in below that)                 |

Numbers that stand in a column use `tabular-nums`. Big single numbers don't.

## 4. The shared parts

Build a screen from these before writing something new.

| File                              | What it gives you                                                                                                                         |
| --------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| `components/app-shell.tsx`        | The frame of every signed-in page: a sidebar on a wide screen, a bar with a menu on a narrow one. `FocusBar` is the bare one for a review |
| `components/page.tsx`             | `PageShell` (`reading` or `wide`), `PageHeader`, `BackLink`, `Loading`                                                                    |
| `components/panel.tsx`            | `Panel` with `PanelHead`, `PanelBody`, `PanelFoot`; `RowLink`, `Disclosure`, `Stats`, `Stat`, `StateLabel`, `Empty`                       |
| `components/form-row.tsx`         | One setting: its name on the left, the control on the right                                                                               |
| `components/question.tsx`         | Answer options, the progress ticks and the confidence mark, for the review and the duel                                                   |
| `components/quote.tsx`            | Words from the student's notes, with where they stand                                                                                     |
| `components/activity-heatmap.tsx` | Answers per day over a year                                                                                                               |
| `components/ui/`                  | `Button`, `Input`, `Select`, `Textarea`, `Label`, and `POPUP` for anything that opens above the page                                      |

A link that should look like a button takes `className={buttonVariants({ variant: "outline" })}`.

## 5. Screens

The patterns come from React Bits Pro's **App UI** set. The last column names the closest block, to look at when you change a screen.

| Screen                      | Layout                                                                                  | Closest block                             |
| --------------------------- | --------------------------------------------------------------------------------------- | ----------------------------------------- |
| Shell                       | Sidebar in two groups, account and theme at the bottom                                  | `app-sidebar-1`                           |
| Sign in, sign up            | The form on the left; on the right, the forgetting curve with and without reviews       | `auth-2`                                  |
| Today `/`                   | Today's plan, duels that wait, four figures, the year, recent notes and the next exam   | `stats-19`, `onboarding-3`, `analytics-9` |
| Notes `/notes`              | A list, one row per note or PDF                                                         | `empty-state-1`                           |
| Note `/notes/[id]`, PDF     | The text on the left; generating questions and the note check on the right              | `editor-1`, `record-view-1`               |
| Ask `/notes/ask`            | One field, then the answer with the lines it is based on                                | none                                      |
| Review `/review`            | No navigation. One question: how sure, then the options, then why                       | `wizard-7`                                |
| Duels `/duels`              | Lists by whose turn it is, and one page that follows the duel from invitation to result | `settings-form-1`, `list-1`               |
| Duel room                   | The chat next to the ten questions                                                      | `chat-2`                                  |
| Exams `/exams`              | A list, and a form with quick dates                                                     | `settings-form-1`, `scheduling-4`         |
| Exam forecast `/exams/[id]` | The verdict as a sentence, its numbers, then two charts                                 | `stats-19`                                |
| Progress `/progress`        | Four figures, confidence against accuracy, recall by note, the year, misconceptions     | `analytics-15`, `analytics-9`             |
| Evaluation `/evaluation`    | The result first, the charts behind it, then how it was measured                        | none                                      |
| Not found                   | What happened and the way back                                                          | none                                      |

The curve on the sign-in page is not a drawing. `components/forgetting-curve.tsx` computes it with our own scheduler, so it changes when the scheduler does.

## 6. Charts

- Lines are 2px, bars at most 24px wide with a rounded end, grids are hairlines.
- Text is ink. The colour is on the mark next to it, never on the number.
- Two or more series get a legend, or their names at the ends of the lines.
- The charts on Exams and Evaluation come with a table of the same numbers.
- Nothing is cut off on a phone: a chart gets narrower with its text at full size. What has to scroll sideways (the year, a wide table) fades out where it goes on.

## 7. Motion

Short and quiet: 120ms on hover and press, 150ms for menus, 300ms for a progress bar. The sign-in curve draws itself once. Nothing loops, and nothing moves for a reader who asked for reduced motion.

## 8. Using React Bits Pro

The licence key is `REACTBITS_LICENSE_KEY` in `.env.local` (never commit it). From `apps/web`:

```sh
REACTBITS_LICENSE_KEY=... npx shadcn@latest view @reactbits-pro/<block>
```

**Don't commit a block's code while this repository is public.** The licence lets us adapt blocks in our own product, but not publish them, "including as part of open source repositories". So we look at a block, then build the screen from the parts in section 4.
