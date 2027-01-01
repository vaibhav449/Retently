# Retently UI design

The page-by-page design of the web app: the colour system, the type, and which React Bits component each screen uses. Read it before changing a screen; change it when a screen's design changes.

## 1. The idea in one line

A calm, colourful study product. **Each part of the app has its own colour, and every memory state has its own colour**, so a student can read their situation at a glance: green is solid, amber is fading, rose is confidently wrong.

## 2. Colour system

Tokens live in `apps/web/app/globals.css`. Never hard-code a hex in a page; use the token.

### Brand and surfaces

| Token        | Light            | Dark      | Use                        |
| ------------ | ---------------- | --------- | -------------------------- |
| `primary`    | indigo `#4f46e5` | `#8b8cff` | Brand, main buttons, focus |
| `background` | `#f6f7fb`        | `#0b0d17` | Page                       |
| `card`       | `#ffffff`        | `#141728` | Panels                     |
| `foreground` | `#14162b`        | `#eef0fb` | Text                       |

### Section hues: one per page, used in the nav pill, page header badge and accents

| Section  | Token      | Hue    | Why                               |
| -------- | ---------- | ------ | --------------------------------- |
| Today    | `today`    | indigo | The brand: the day starts here    |
| Notes    | `notes`    | amber  | Paper and highlighter             |
| Review   | `review`   | violet | Focus and recall                  |
| Duels    | `duels`    | lime   | Play, and unlike any state colour |
| Exams    | `exams`    | coral  | Deadlines, urgency without alarm  |
| Progress | `progress` | teal   | Growth                            |

### Memory states: the same meaning on every screen

| State         | Token           | Hue     | Meaning         |
| ------------- | --------------- | ------- | --------------- |
| Solid         | `solid`         | emerald | Recall ≥ 90%    |
| Steady        | `steady`        | sky     | 75–90%          |
| Fading        | `fading`        | amber   | < 75%, due soon |
| Misconception | `misconception` | rose    | Sure and wrong  |
| New           | `fresh`         | violet  | Never reviewed  |

### Confidence buttons

Sure is emerald, Think so is amber, and No idea is slate. Before the answer they are tinted outlines; the chosen one fills.

## 3. Type

- **Display:** Bricolage Grotesque (titles, big numbers). A friendly product grotesque, not a literary serif.
- **Body:** Geist.
- Numbers use `tabular-nums`.

## 4. Pages and components

"RB" is React Bits. _Used_ means the component is installed in `apps/web/components/react-bits/` and rendered. _Adapted_ means a Pro block was rebuilt with our data and lucide icons, because the original depends on hugeicons and the `app-ui-theme`.

| Page                              | Layout                                                                                          | React Bits                                                                                                                                                                                                   | How it's used                                                                                                                                                                   |
| --------------------------------- | ----------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Shell** (every signed-in page)  | Sticky top bar: logo, tabs, theme, account                                                      | Adapted: Pro `navbar-8` (tab bar with an animated pill)                                                                                                                                                      | The pill slides between tabs (motion `layoutId`) and takes the section's hue                                                                                                    |
| **Sign in / Sign up**             | Split: form on the left, art on the right                                                       | Used: Pro `auth-4` (orbital ring); Starter `blur-highlight`. Adapted: Pro `authentication-7` (password strength)                                                                                             | The orbit is the knowledge graph: subject chips (Physics, Calculus, Biology…) circle the Retently mark. Sign-up shows a password strength meter                                 |
| **Today** (`/`)                   | Greeting, then a "today's plan" hero, then stats, then a 2-column grid                          | Used: Starter `staggered-text` (greeting), Pro `stats-22` (activity heatmap). Adapted: Pro `analytics-10` (radial goal), Pro `onboarding-3` (getting-started checklist), Pro `empty-state-1`                 | The hero shows a radial ring of today's questions. The heatmap shows the last year of review days in progress teal. New users see a 4-step checklist instead                    |
| **Notes** (`/notes`)              | Header, then a grid of note cards                                                               | Adapted: Pro `card-8` (file tiles), Pro `empty-state-5`                                                                                                                                                      | Each note gets a "notebook cover" in one of 6 hues, picked from its id, so notes are easy to tell apart                                                                         |
| **Note editor** (`/notes/[id]`)   | Title bar, editor, then the question-generation panel                                           | Adapted: Pro `editor-1` (toolbar)                                                                                                                                                                            | Amber accents for the notes section                                                                                                                                             |
| **Review** (`/review`)            | Focus mode: one question card, centred                                                          | Used: Starter `celebration-cursor` (confetti burst when the plan is done). Adapted: Pro `wizard-7` (one question per step), Starter `story-player` (segmented progress), Pro `empty-state-3` (all caught up) | A segmented bar shows each question of today's plan. Confidence buttons use the confidence colours. The reveal uses the memory-state colours. Finishing the plan fires confetti |
| **Duels** (`/duels`)              | Three lists; a form; one page that follows the duel; a room with the chat next to the questions | Own, from the review screen's shared parts (`components/question.tsx`)                                                                                                                                       | The clock is a number and a bar; a screen reader hears it at 10 seconds                                                                                                         |
| **Exams** (`/exams`)              | Header, then exam cards                                                                         | Adapted: Pro `scheduling-4` (deadline presets)                                                                                                                                                               | Each card has a coral countdown chip. The form offers quick dates (+1 week, +2 weeks, +1 month)                                                                                 |
| **Exam forecast** (`/exams/[id]`) | Headline, readiness dial, stats, charts                                                         | Used: Starter `instrument-dial` (readiness gauge)                                                                                                                                                            | The dial sweeps to the share of questions predicted at target on exam day                                                                                                       |
| **Progress** (`/progress`)        | Stat strip, then calibration and mastery, then heatmap and misconceptions                       | Used: Pro `stats-22` (heatmap). Adapted: Pro `analytics-15` (bullet charts with targets), Pro `dashboard-8` (progress rings)                                                                                 | Calibration is drawn as bullet bars: actual accuracy against the target mark. Each topic gets a ring in its memory-state colour. Misconceptions are rose cards                  |
| **Not found**                     | Centred                                                                                         | Used: Pro `404-3` (blurred numerals)                                                                                                                                                                         | Indigo-to-violet numerals                                                                                                                                                       |

## 5. Motion

Motion explains, it doesn't decorate. Use it for the nav pill sliding, the dial sweeping, the heatmap filling, the greeting staggering in, and confetti only on finishing the plan. Every animated component respects `prefers-reduced-motion`.

## 6. Adding a React Bits component

The license key is `REACTBITS_LICENSE_KEY` in `.env` (never commit it). From `apps/web`:

```sh
REACTBITS_LICENSE_KEY=... npx shadcn@latest add @reactbits-starter/<name>-tw   # components
REACTBITS_LICENSE_KEY=... npx shadcn@latest add @reactbits-pro/<block>          # blocks
```

Move the file into `components/react-bits/`, replace demo copy and colours with our tokens, and add it to the table in §4.
