# QuizDock — UI system: rules and the three-lot rework

> **Delivered**: the three lots shipped, and later reworks are written in as they come. This page keeps the rules and decisions taken from the September 2026 review of every screen on; what is still to decide is in §5.
>
> Method: each screen was inventoried from the code (every control, piece of information, shortcut and state, phase by phase), criticised, then redrawn on a single frame that places every inventoried element. Mock-ups were reviewed and settled by the maintainer; this page is their written outcome.

---

## 1. Cross-cutting rules

### 1.1 Actions
- **One primary action per screen**, always in the same place for a given screen. Its label is a **verb + object**: *Start quiz*, *Reveal answer*, *Show Q2*, *Next quiz…*, *Back to live*, *Present*, *Join the room*.
- **Colour of an action says what it does**: green (`main-action`) = go live (*Present*, *Start quiz*, *Start anyway*, *Next quiz…*); blue (`default`) = any other primary action.
- **Destructive actions** use a red outline (`destructive-outline`), are never next to the primary action, and sit after a separator in a menu when they are rare.
- **Rare actions** go in a `⋯` menu; nothing is reachable only on hover. A menu that drops down opens from **vertical dots** (`EllipsisVertical`, ⋮), with or without a label (*⋮ More*).
- A **reversible** gesture (remove a block, release the host seat) gets an *Undo* notice instead of a confirmation; an **irreversible** one keeps its confirmation.
- A control is **never hidden then shown** because of the state: it is greyed with its reason (a *Pause* with nothing to pause, a *Delete* a room is using).

### 1.2 Vocabulary
- One word per thing: **room** everywhere (never *session* on the participant side).
- No emoji inside labels; icons are separate elements.
- Dates and numbers follow the interface language (no hard-coded locale).

### 1.3 Frames
- A screen keeps **one frame across its states**: what moves is content, never the position of controls or of the outline.
- **No dead end**: every final or error screen offers a way on (join another room, try again, back to home). The app has a *not found* page and an *error* page.

### 1.4 Contrast
- On a question or slide background, the two-layer rule of #130 applies (text with a halo; UI on an opaque support with a two-tone edge; local palette through `data-scheme` and the `on-backdrop:` variant).
- **Field outlines reach 3:1** against the page (WCAG 1.4.11): the `--input` token goes to about `oklch(0.6 0 0)`; `--border` stays for decorative separators.
- A wrong or inactive answer is **greyed at low contrast, never made transparent**; the right answer keeps its colour and a two-tone ✓ mark.

### 1.5 Validation — permissive, constrain only when there is no other choice
| Level | What | What the author sees |
|---|---|---|
| 1 · Impossible by construction | Maximum lengths, 8 options, 20 accepted answers, 30 blocks / 10 per column, ordering positions chosen by swap, video *or* sound, image *or* gradient background, decimals accepted | A counter that stops at the limit; an *Add* button that says "8 max". Never an error. |
| 2 · Corrected automatically | Time clamped to 5–240 s, reveal delay to 1–300 s, negative tolerance to 0, empty rows/answers/blocks dropped, ticks reset on a type change, whitespace trimmed | A note under the field, not an error. |
| 3 · Completeness, checked at publication | A right answer ticked, at least 2 options, at least one accepted answer, a prompt or a media, pictures and their alt text (existing product decision), target and tolerance, a slide that shows something | *Save* always works; the step carries ⚠ in the list; *Publish* opens a checklist that leads to each step. Saving an incomplete step in a *ready* quiz offers to move it back to draft. |
| 4 · Blocking at save | Technical integrity only: unknown media, media of the wrong kind, concurrent save, item deleted meanwhile | Error on the field concerned, summary next to *Save*. |

- One way to show errors everywhere: **under the field**, a **summary next to *Save*** with links, **focus on the first** one. No native browser bubbles (`noValidate`).
- The shared schema in `@quiz-dock/contracts` separates **structure** (levels 1, 2, 4: always required) from **completeness** (level 3: required to become *ready*, and for any save in a *ready* quiz). The front validates with the same schema as the server.
- The API keeps the **field path** of every validation error; every business rule carries a **domain code** with its own text; a test fails when a code the server can send has no translation.

### 1.6 Typography, widths, warnings
- `PageTitle` (`text-2xl font-bold tracking-tight`) and `SectionTitle` (`text-lg font-semibold`) everywhere; the spaced uppercase style is reserved for form legends.
- Page widths only through the `content-*` tiers; no raw `max-w-*`.
- Warnings through `--warning` / `--warning-text` (`Notice tone="warning"`, `Badge variant="warning"`); no hard-coded `amber-*`.

### 1.7 How — using the stack
- **Tailwind v4**: tokens in `index.css`, custom variants (`on-backdrop:`), no per-component colour.
- **Zod schemas in `@quiz-dock/contracts`**, shared by NestJS and the front; **TanStack Form** field validators built from them.
- **TanStack Table** for the history, results and room tables (sortable columns).
- **Orval**-generated clients stay the only REST access; error mapping keeps field paths.
- **Vitest** for components and the translation-coverage test; **Playwright** for one screenshot per screen and state, to catch regressions of the frames.

### 1.8 Motion — one layer, below the components
The live screens (projection, phones) move between steps; the rest of the app does not. Motion is a layer the game components do not know about, so a new screen or question type gets it for free.
- **One place**: `game/motion/` is the only code importing Motion — its tokens (durations, easing, stagger), the root setting (the system's *reduce motion* honoured: movement off, fades kept) and the primitives below.
- **Automatic, at the root of a live screen**: when the step changes, the previous background fades out over the new one (gradient, picture, video or none: nothing is duplicated), then the step's top-level elements come in one after the other.
- **Two primitives where a component must say what moves**: a number that counts up (scores) and a list that reorders by sliding (the standings, keyed by player; the top three set apart rise into a place they have just taken). The reveal's bars fill from zero; the podium's steps rise third, second, first.
- **Three levels**: the instance's default for new rooms (`LIVE_MOTION`), the room's switch in the console (*Animations*, at any time, every screen follows), and each device's *reduce motion* (fades only). No per-user setting: the system's does that job.
- **Never in the way of the game**: purely visual, short (about half a second); no timer, sync or media start waits for an animation. Only opacity and position move, for the projectors and old phones. Animations are off in tests.

---

## 2. Lot 1 — live, host side

### 2.1 Console
- **Columns up to the top** (2026-12-11): no full-width band. The console is three columns, **Stage · Quiz · Players**, each with its own head saying what it is and holding its own controls. Side by side from 90rem (22rem each, 24rem from 120rem); below, one side column with **Quiz | Players** tabs, each tab an icon, its key figure and its label: a fallback, two columns being the aim.
- **Phone**: the three panes become tabs in the top bar, between the logo and the menu — icon and key figures only (the PIN; the steps played / total; the participants, a red lock when closed). *N live* moves into the menu.
- **Stage head**: the lobby's name (editable), its sound and settings (*Animations* among them); the **Console · Projection · Participant** views; *Projection window* (*Projection* on a phone) and cast.
- **Quiz head**: the quiz's title, "N questions · M slides", the progress in play; *Change* on the right in the lobby; ◀ ▶ to look back. The outline lists every step with its type and duration, each row tinted with its type's colour as in the timelines, played ones fainter; a played step opens again read-only. A lobby with no quiz keeps the column, with a placeholder and *Choose the quiz*, when there is room for it.
- **Players head**: how many are connected; the PIN on the right (opens the invitation: QR, address, share, invitation address); *Open / Closed to newcomers*, *Listed*. Then the players: ready, media loaded, remote, remove for N minutes.
- **Centre, in the projection's 16:9**: the lobby's invitation, a slide's canvas. From a tablet up, a question and its reveal show **as the projection draws them, at scale** — picture, prompt and tiles keep the room's proportions — and under it, taking the height left, what only the host sees: the question's number, its time (−5 … +5), the hints, the sound's transport, the answer key in words, the answers received; the leaderboard at the reveal. Looking back, and on a phone, the console draws the step itself (on a phone in a smaller em base, so the tiles' words stay whole).
- **Transport bar**, under the stage, the same in every phase: *Pause* (Space key shown), **Stop ▾** (*Stop the quiz…*, *Close the lobby…*, as equals), the phase and what decides when to move on ("12 of 14 answered · 14 s left", auto countdown), the *Auto* switch with AUTO under it, and the single primary action. On a phone it keeps one line: icons only, the primary's label cut short.
- **Margins**: below 120rem (restricted screens, laptops included) no side margins and no gap under the top bar, the top bar's included.
- Every phase keeps the frame: lobby, media loading, slide, question, reveal, looking back, podium. Before starting, the fixed-once-started settings are grouped ("Before starting").

### 2.2 Projection
- **Top band** (every phase): where the game is ("Question 1 / 10", room, quiz), the clock in the centre, the join reminder (address, PIN, small QR) on the right while the room is open to newcomers.
- **Stage**: the prompt always at the top, same size at the question and the reveal; at the reveal **the tiles stay in place**, each filled in proportion to its answers with its count and percentage; wrong ones in low-contrast grey.
- **Bottom band**: the room's status in large type ("12 / 14 answered", "9 / 14 found it", "11 ready", "Paused", "Waiting for the host").
- A real **leaderboard** screen (the top three apart, then score bars down to the tenth, as many as the screen holds); looking back and pause are visible to the room; *Waiting for the host…* is distinct from *Paused*.
- Only exception to the frame: a **slide** (the author's full-screen composition) keeps just a "Join · PIN" chip,
  after its clock when the game leaves it by itself (auto mode): the same bar as a question's, on the phones too.
- Corner buttons keep their two-tone edge.

### 2.3 Sound
- The projection plays the room's sound; the console controls it entirely (issue #150). The fullscreen click also unlocks the sound.

---

## 3. Lot 2 — authoring

- **Dashboard**: the whole card opens the editor; one visible action (*Present* when ready, *Mark as ready* when draft); `⋯` for preview, history, archive, delete. *New quiz* opens the new quiz's editor.
- **Editor frame**: the quiz frame (title, description, settings) saves by itself with a visible *Saved*; its head is the common one, with a `⋮` (history, export, archive · delete). One primary action at the right of the title, what the status calls for next: *Mark as ready* on a draft, *Present* when ready, *Restore* when archived; *Publish* stands before *Present* on a ready quiz (SPECIFICATIONS-SHARED-PLAY §6), and what it does is said under the title; *Back to draft* and *Publish* are icons. List rows show their actions on the selected row and a `⋯` on the others; the rail keeps the `⋯`. On a phone the form opens when a step is picked, not on load.
- **Question form**: order *Type · Prompt · Answers*, then folds *Media · Timing · Points · Explanation · Background*, each with a summary that is always filled. A live preview (projection / phone) made of the live components. *Correct* is a readable toggle; changing type resets ticks and says so; *True/False* comes with *True* ticked; ordering positions are chosen as "1st, 2nd…" (1-based, swap on conflict; the players still see the author's order); numeric target and tolerance accept decimals; accepted answers show "n / 20"; the scoring help is written under the choice; alt text and credit of a media are saved with the form.
- **Slide form**: same error display as the question; alignment as icons for text and image; removing a block offers *Undo*; empty blocks are flagged "empty — skipped when saved".
- **Preview page**: step list, ← → keys, *Back to the editor*, projection / phone switch.
- **Every list has one bar** (`ListBar`): the search, the filters, the order, list or grid; the tags under it; then how many there are, with *Show all* as soon as a filter hides something. A filter in use is outlined. On a phone, all but the search is behind *Filters*. Its items are `ListCard`s, 20 a page (`usePages`), four in a row at most on a grid. What varies is where a list starts and how long it keeps its filters. *My quizzes*: kept for the tab, the archived ones and the other hosts' hidden at first, drafts on top whatever the order. *Selections*: the same, from the host's own. *Themes*: kept for the tab, a grid at first, one list with the origin as a filter, the hosts' before the shipped ones; *Customize* starts a theme from any of them, a pencil opens those one may change. *The store*: a grid at first, its language kept by the browser and the rest for the tab; quizzes or selections is one of its menus, and its search has a line of its own. *Open lobbies*: a list only, the bar from five lobbies on, nothing kept; *Resume* is the main action, *Projection* and *Close* icons. *Sessions* and the administration's quizzes and accounts are tables under the same bar (`DataTable`'s `paged` sorts them whole, then cuts), their filters kept for the tab; the audit's is not, one left on would hide what just happened, and its log goes by *Newer* and *Older*. *Media*: the newest first, its own number a page. *The home page* stays simple: a search alone, once a list does not show whole at a glance.
- **Every page about one thing has one head** (`PageHead`: a quiz, a selection, a theme, an item of the store, a session, a quiz's preview, reviews and history). First line: ← to where it is listed, its name (`EditableTitle` when it is one's own), its status, *Read-only* or *Saved*; at the right, as in a list, the other actions as icons, the main one in words, the `⋮` last (`MoreMenu`). Second line: its description or what there is to know, and its settings (`SettingsLine`). On a phone the actions take a line of their own and the settings slide. *My account* and the pages where one plays keep theirs.
- **The actions of a list** (`ListActions`: My quizzes, the selections, the store): one main action, in words, always at the right and in one column on a list, its `⋮` last. The others are icons at its left (at the other end on a card and a phone), named by their tooltip. The main one is what the item calls for: *Present*, *Edit* on a draft, *Restore* on an archived quiz, *Install* or *Open* in the store. *Mark as ready* is the editor's alone, where what is missing shows.
- **A quiz's picture says its language** (`QuizPicture`), in its bottom corner, on every list: in its own words when there is room, else by its code, and not on a picture too small for it. The line of facts repeats it only where the picture is not shown.
- **Templates**: *Install* on every card and page of the store, *Open* once installed; *Create a quiz from this* for a quiz another host shares; *Withdraw* only for the author (or an admin), red outline, in `⋯`. A template's page **is the preview page**: the server reads the template through the import that makes the copy and returns its steps in the quiz's shape (media under stand-in ids with their catalogue URLs), and the page draws them with the quiz preview; only its header differs (author, licence, language, *Install*).
- **Read-only quiz**: same status colours as the editor; "No questions yet".

---

## 4. Lot 3 — entry, account, phone, back office

- **Join**: one component on the home page and `/join`; six digit boxes, numeric keypad; the PIN is checked as soon as the 6th digit is in (the room's name shows, or the error under the boxes). A signed-in host sees "Continue to my quizzes →".
- **Sign in**: local mode in one step (seat state, name, how long to keep it, an optional passphrase that locks the seat — offered checked when the page is reached from the internet —, *Take the host seat*; seat taken: *Join a room as a participant*, and on a locked seat its holder's name signs back in with the passphrase); OIDC button with a loading state; the callback's error offers *Try again* and *Back to home*.
- **Phone, before the game**: "Joining Claire's room" on the nickname form, a 20-character counter; the lobby shows who I am, then *I'm ready* as the primary action at the bottom, sound and *Share the projection* as secondary actions.
- **Phone, ends**: removed → *Join another room*; host gone → an indicator and *Waiting for the host…*; end → feedback then *Join another room*.
- **Account and menus**: the profile in plain language (technical details folded), an error state; the user menu and the burger carry the same entries (including *Instance media*); the burger stays open while the seat is adjusted; *Release the seat* offers *Undo*.
- **History**: dates in the interface language, success as a bar, sortable columns, an empty state leading to *Present this quiz*.
- **Open rooms**: state and players first, then *Stop…* (red outline), *Projection*, *Resume* (primary); load and stop errors shown.
- **Instance media**: visible filter labels; *Delete* greyed with its reason when a room plays the file; actions inside the preview; a tab title.

---

## 5. Open points

- *Duplicate* one's own quiz (today only *Create from this quiz* on someone else's): an addition to decide.
- Shuffling an ordering question's items for the players: an addition to decide.
- A question's alt text for picture answers stays required at publication (existing decision); reopened only on request.
