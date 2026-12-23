# QuizDock — Plugins (displays added by choice, shared through the store)

> A **plugin** adds to an instance what the core does not carry: first a **display** that takes the place of a named
> zone of a live screen (the answer distribution as a vertical bar chart, #322 / PR #323), later the step types,
> element kinds and layouts that [SPECIFICATIONS-STEP-MODEL.md §8](./SPECIFICATIONS-STEP-MODEL.md) keeps the door
> open for. A plugin is a folder holding a manifest and a script; the script declares custom elements; the manifest
> says which **slot** each one fills. Plugins are shared as quizzes and themes are, through authors' collections and
> the community store ([SPECIFICATIONS-STORE.md](./SPECIFICATIONS-STORE.md)).

Status: **draft** (2026-12-15). Nothing is built. The estimates are the author's, in working days for one
developer, and are not commitments. The open points of §10 come before any code.

**Not to be started yet** (maintainer's decision, 2026-12-16). This work begins only once QuizDock has had a
stable version for several weeks. It is a precondition, not a preference: the slots and their data become a
promise to plugin authors, and a base still moving under them would break every plugin at each release.

---

## 1. Why

- **Keep the core compact.** A variant display that suits some rooms and not others (#322) should be a choice, not a
  rule built into every instance.
- **Let variants live outside the core**, written and kept by whoever wants them, without a pull request to QuizDock
  and without a fork that drifts at each release.
- **One simple contract**: named slots and the data each one receives are stable; everything else may change.

Not the aim: replacing a whole screen with another frontend, sandboxing untrusted code, or a marketplace.

---

## 2. Principles

- **A plugin is a folder**: `plugin.json` and a script. No build step is required of an author.
- **Custom elements, not React components.** The script calls `customElements.define`; QuizDock renders the element
  in the slot and sets its data. A plugin depends on no library of QuizDock's and is written in anything that runs in
  a browser.
- **Data in, nothing out.** A display receives plain data from the contracts and the room's environment. It sends
  nothing to the server and gets no socket, no callback, no React context.
- **The built-in display is always there.** A plugin that is missing, incompatible, slow to load, in error, or that
  declines (too little room, a case it does not handle) leaves the zone to the built-in. The projection is never
  blank because of a plugin.
- **Built-ins are displays of the same slot** (STEP-MODEL §2, *built-ins are extensions*): QuizDock's own display
  of a slot is registered in the slot's registry under `quizdock.*`, as a plugin's is, and takes the slot's data and
  nothing else. What a plugin cannot be given, the built-in does not take either: a gap in the API shows in the core
  before it shows at an author's.
- **Built-ins stay in the core.** They are React components, shipped in the application, translated with it and
  covered by its tests. They are not folders with a manifest and are not loaded at run time: the fallback must not
  depend on the loader it stands in for.
- **Three separate decisions**: the administrator *installs* and *enables* a plugin on the instance; the host
  *chooses* it for a room. Nothing is on by default.
- **Display plugins leave no trace in a quiz.** They are not written to the quiz, the bundle or the snapshot: a quiz
  plays the same on an instance without them. (Plugins bringing step types or element kinds will, under the rules of
  STEP-MODEL §8.)
- **Code is not content.** A quiz or a theme is data, checked by a schema. A plugin runs in the page with the page's
  rights (§7). Its installation, its review in the store and its updates are stricter than a quiz's.

---

## 3. What exists today

Read on `dev` (cdeece8b), 2026-12-15.

### 3.1 The live screens

| Screen | File | How the zones are chosen |
|---|---|---|
| Projection | `apps/frontend/src/routes/screen-page.tsx` (`ScreenSurface`) | One if/else chain on `view.state`, the frame built by local closures |
| Phone | `apps/frontend/src/routes/player-page.tsx` (`PlayerView`) | The same, with the answer control and the join form |
| Console | `apps/frontend/src/routes/control-page.tsx` (`HostConsole`) | Phases by key; embeds the projection and the phone as previews |
| Previews | `routes/quiz-steps-preview.tsx`, `game/participant-preview.tsx` | The same components on a synthesised view |

The screens read a `GameView`, a frontend type (`game/use-game-session.ts`) merging the server's payloads with
client state. It is not a contract.

Zones whose props are already contract payloads only (with translations, theme and motion read from React context):

| Zone | Component | Data |
|---|---|---|
| Answer revealed, room screens | `RoomReveal` (`game/live-interactions.tsx`) | `QuestionStartPayload`, `QuestionRevealPayload`, the surface |
| Answer revealed, phone | `PhoneReveal` | the same, and the participant's answer |
| Leaderboard | `StandingsBoard`, `LeaderboardList` | `LeaderboardRow[]` |
| Podium | `Podium` | `LeaderboardRow[]` |
| Room standings | `RoomStandingsPanel` | `RoomStandingsPayload` |
| Slide | `SlideView` | `SlideShowPayload` (plus playback and variables from context) |
| Media loading | `ReadinessMeter` | `MediaReadinessPayload` |

Zones tied to internal state, not candidates as they stand: the question while it is answered (clock, media
playback, hint, 50:50), the phone's answer control (draft state, submit), the lobby (inline, with socket emits),
everything on the console.

### 3.2 The registries

Lot 6 of the step model left one registry per thing an answer mode or an element kind brings. Four have a
`register…` function that refuses a duplicate (`registerInteractionLive`, `registerAnswerModeModel`,
`registerAnswerModeEditor`, `registerElementKindUi`); none is called outside its tests. `question-element-editors`
is a static literal. Two guard tests refuse a mode's or a kind's name tested outside the registries. The contracts
hold open registries with namespaced identifiers (`vendor.name`) for step types, element kinds and layouts.

The editor's registries are keyed by answer mode, the live screens' by QTI interaction; they hold React components:
they answer "how does this play", not "which display did this room choose". A slot is a different axis; §5 adds it beside them.

### 3.3 What reaches a display

- **Theme**: `LiveTheme` sets CSS custom properties on a wrapper (`--answer-red` … `--answer-teal`, `--primary`,
  `--ring`, `--primary-foreground`, the font family). A custom element inherits them, in light or shadow DOM. Not
  set there: `--answer-*-foreground`. Markers (shape, letter, number), slot icons and the motion style exist in React
  context only.
- **Motion**: the room's switch and the device's preference give a level (`none`, `fade`, `full`) through
  `useMotionLevel`; timings come from the theme's motion style. Neither is visible on the DOM.
- **Language**: the audience language of the room, through i18next.

### 3.4 Loading and serving

- Nothing loads code at run time: no `customElements`, no script injection, no iframe.
- The content security policy (`apps/backend/src/common/csp.ts`) allows scripts from the instance only
  (`script-src 'self'`), no frame, connections to the instance only. A script served by the instance passes it
  unchanged.
- In the single image the backend serves the application and sets the policy. In the split Compose stack nginx
  serves it and sets **no** policy and no `nosniff`; it proxies `/api/`, `/socket.io/` and `/config.js`.
- Media are streamed by the API with a content-type allow-list; nothing is served as JavaScript from a data volume.
- Instance settings: environment variables declared in `packages/contracts/src/admin/settings.ts`, some overridable
  from the administration (`instance_setting`). Room settings live in the room's Redis record and reach the screens
  by `room:*` events (`room:motion`, `room:sounds`); the host sets them in the lobby settings, tab *Screens*.

### 3.5 The store

Authors' collections hold `quizzes/` and `themes/` folders; the publication action validates each, builds
reproducible zips and an `index.json` whose entries carry a `kind`, a `url`, a `sha256`. QuizDock reads the
registries named in `QUIZ_STORE_URL` (off by default), downloads from allowed hosts, checks the sha256 and imports a
copy. A source is reviewed once, at registration. The *Themes* tab of the community page is not built yet.

---

## 4. The plugin

### 4.1 The folder

```
bar-chart.quizdock-plugin/
  plugin.json
  main.js
  preview.webp        (optional, the store's card)
  README.md           (optional)
```

### 4.2 The manifest

```json
{
  "id": "alice.bar-chart",
  "name": "Vertical bar chart",
  "version": "0.1.0",
  "api": 1,
  "licence": "MIT",
  "main": "main.js",
  "displays": [
    {
      "slot": "screen.reveal.answers",
      "element": "alice-bar-chart",
      "interactions": ["choice"],
      "label": { "en": "Vertical bar chart", "fr": "Histogramme vertical" }
    }
  ]
}
```

- `id` is namespaced as the registries' identifiers are (`vendor.name`); `quizdock.*` is QuizDock's.
- `api` is the plugin API version the plugin was written for (§6).
- `element` must start with the vendor (`alice-…`), so two plugins never define the same tag.
- `interactions` narrows a display to the QTI interactions it draws; for another one the built-in shows.
- The manifest is declarative and checked by a JSON Schema published in `schema/` beside the bundle's, so the store's
  action and an instance check it the same way.

### 4.3 The element

QuizDock renders the element in the slot and sets two properties, again at each change:

- `data`: the slot's data (§5), plain objects from the contracts, frozen.
- `env`: `{ api, slot, surface, locale, motion }`, `motion` being `none`, `fade` or `full`.

The element may dispatch one event, `qd-decline`, to hand the zone back to the built-in for the current step (too
little room, a case it does not draw). Nothing else goes from the plugin to QuizDock.

Around the element QuizDock provides:

- **the theme's CSS variables**, inherited: the answer colours and their foregrounds, the primary colour, the font;
- **the motion timings** as CSS variables, and the level as an attribute on the theme wrapper;
- **a small kit of QuizDock's own elements**, the first being `<qd-option-mark>`: an option's marker (shape, letter,
  number or the theme's icon) drawn as the theme says. The kit grows only on a plugin's proven need.

The plugin brings its own texts, keyed by `env.locale`; they are not in Weblate.

---

## 5. Slots

A slot is a named zone of one screen, with a data type from the contracts and a registry of displays. The catalogue
is public and versioned with the API. It opens one slot at a time, each tested on its screen.

Each slot's registry holds QuizDock's own display first (`quizdock.standard`, per interaction kind where the slot
is dispatched by kind), then the displays of the enabled plugins. The host's list for a slot shows them alike,
*Standard* being the default and the fallback. A zone becomes a slot the day its built-in is registered this way;
the zones tied to internal state are converted only when a plugin needs them.

| Slot | Screen | Data | State today | Opens |
|---|---|---|---|---|
| `screen.reveal.answers` | Projection | `{ question, reveal }` | Contract data; dispatched by interaction kind | First (lot 1) |
| `screen.leaderboard` | Projection | `{ rows, max }` | Contract data | Lot 6 |
| `screen.podium` | Projection | `{ rows }` | Contract data | Lot 6 |
| `phone.reveal.answers` | Phone | `{ question, reveal, yourAnswer }` | Contract data | Lot 6 |
| `screen.lobby` | Projection | to define | Inline JSX with socket emits | Not planned |
| Question while answered | Projection, phone | — | Clock, playback, hint and 50:50 are internal | Not planned |
| Console zones | Console | — | Callbacks everywhere | Not planned |

A plugin chosen for the projection also shows in the console's projection preview, which draws the same surface.

---

## 6. Versions and upgrades

- **One number**, `PLUGIN_API_VERSION` in the contracts, covers the slots, their data, the environment, the CSS
  variables and the kit.
- Adding a slot, an optional field or a kit element does not change it. Removing or changing one does.
- QuizDock states the versions it accepts. A plugin whose `api` is not among them stays installed, is not loaded, and
  the administration says why; rooms that chose it show the built-in.
- While QuizDock is `0.x` the API may change at a minor release; the release notes say so. The API's own stability is
  promised from the day it is declared stable, not before.
- A plugin's files are stored per version; an upgrade of QuizDock touches none of them.

---

## 7. Trust and security

**A plugin's script runs in the page.** It can read what the page can read (in the host's browser, the host's
session) and send to the instance what the page can send. The content security policy stops it from loading scripts
or opening connections elsewhere, but pictures may be fetched from any HTTPS host, which is enough to leak data.
Custom elements isolate nothing. This is the price of the simple model and is accepted, with these limits:

- **Off unless the operator turns it on**: a setting in `.env`, not overridable from the administration.
- **Only an administrator installs, enables or updates** a plugin. A host chooses among the enabled ones.
- **Loaded only where it is shown**: the script is fetched by the screen that has a slot filled by it, in a room that
  chose it — in lot 1, the projection only. The editor, the dashboard and the administration never load a plugin.
- **Pinned**: an installed plugin is one version and one sha256. No silent update; an update is an administrator's
  act and shows what changes (version, source).
- **Served by the instance**, from its own storage, with a JavaScript content type and `nosniff`; never from the
  store, never from a media route.
- **Stricter in the store** than a quiz (§8).

To settle first: the split Compose stack sends no content security policy (§3.4). The limits above assume one; the
stack gets the same policy as the single image before plugins are allowed on it.

---

## 8. Plugins in the store

The store's model is kept as it is: authors host, the store lists sources, instances read indexes.

- **Collection**: a `plugins/` folder beside `quizzes/` and `themes/`, one folder per plugin.
- **Publication action**: validates `plugin.json` against the published schema, refuses a file that is not a script,
  a style, a picture or a text, a script over a size limit, a licence outside the allow-list for code (to settle,
  §10), a `main` that is missing; builds `<id>.quizdock-plugin.zip`, reproducible as the others.
- **`index.json`**: a `plugins` list, each entry with `kind: "plugin"`, `id`, `version`, `api`, `url`, `sha256`,
  `size`, `licence`, `preview`, the slots it fills. Old readers ignore the list.
- **QuizDock**: a *Plugins* tab on the community page, shown to administrators only, when plugins are on. It lists
  the plugins whose `api` the instance accepts; *Install* downloads through the guarded download, checks the sha256,
  checks the manifest again, stores the files. Installed is not enabled.
- **By hand**: the same zip installs from the administration, without any store.
- **Review**: a source registered for quizzes is not thereby trusted for code. A source asks for plugins separately
  and the maintainer reads the code at registration; reports and removal remain the safeguard afterwards (the
  Obsidian model: the first submission is reviewed, updates are not). The store's page says plainly that a plugin is
  code run by the instance, reviewed once.
- **Site**: the `/store` page lists plugins with their slots; `store.json` carries them.

---

## 9. The example: #322 / PR #323 as a plugin

**What the pull request does.** On the projection, when a choice question is revealed, it draws one vertical bar per
option on a common baseline, the count above, the option's marker below, over the answer tiles kept in colour; the
bars rise when motion allows. It falls back to the compact gauges when a picture or the room leaves too little
space. It adds `projected-choice.tsx` (105 lines), a flag on the answer-mode registry, a `projection` variant inside
`OptionGrid`, and changes the UI system's rule that greys wrong answers: 207 lines added across six files of the
core, for every instance.

**What it reads.** `question.interaction.choices` (id, text, colour, shape), `reveal.tally.counts`, `reveal.correct`;
the theme's colours and markers (`ShapeIcon`); the motion level and timings; the room left by its neighbours.

**As a plugin.** One folder, nothing in the core:

- `plugin.json`: the manifest of §4.2, slot `screen.reveal.answers`, interaction `choice`.
- `main.js`: an element `alice-bar-chart` that, on `data`, draws the bars and the tiles under them.

| Need in the pull request | Met by |
|---|---|
| Options, counts, right answers | `data.question`, `data.reveal` |
| Bar and tile colours | `var(--answer-red)` … and their foregrounds |
| The option's marker on each bar | `<qd-option-mark>` from the kit |
| Bars rise only when motion is on | `env.motion`, the timing variables |
| Gauges when there is a picture or no room | `qd-decline`: the built-in takes the zone back |
| Tiles kept in colour under the chart | The plugin draws its own tiles: the slot is the whole answers zone |
| Not on picture choices, console, phone | `qd-decline` when the choices are pictures, and the slot being the projection's |

The open design question of the pull request (grey or coloured wrong answers) disappears: the built-in keeps the UI
system's rule, the plugin makes its own choice.

**Its cost for an author**: about 200 to 300 lines of plain JavaScript and CSS, since the tiles are redrawn. It is
the test of lot 1: if writing it needs anything the API does not give, the API is wrong, not the plugin.

**Its life**: the author keeps it in their collection under `plugins/bar-chart/`; the action publishes it; an
administrator installs it from the *Plugins* tab and enables it; a host picks *Vertical bar chart* in the lobby
settings, tab *Screens*, for the answers revealed.

---

## 10. Open points (before any code)

1. **The word.** STEP-MODEL §8 says *extension*, the roadmap says *plugin API*. One word is needed, in the code, the
   interface and the store. Proposed: *plugin*.
2. **Where a display is chosen.** Proposed: by the host, per room, among the plugins the administrator enabled, with
   an instance default. Alternative: per quiz, which writes a plugin's identifier into the quiz and its bundle.
3. **The accepted risk of §7**: scripts in the page, no sandbox. The alternative is an isolated frame per display,
   set aside as too heavy; it stays possible later behind the same manifest.
4. **Licences for code** in the store: the Creative Commons list of quizzes does not suit software. Proposed: MIT,
   Apache-2.0, BSD-2-Clause, BSD-3-Clause, ISC, MPL-2.0.
5. **Review of updates** in the store: once per source (proposed, §8) or at every version.
6. **Whether a plugin may bring a stylesheet** applied outside its element. Proposed: no; styling the built-ins is a
   theme's work.

---

## 11. Lots and milestones

**Precondition for every lot, lot 0 included**: a version of QuizDock that has been stable for several weeks (see
the status at the head of this brief).

Each lot is a branch from `dev`, merged once green. Lots 1 and 2 change no screen. A lot with a new screen starts
with a mock the maintainer validates.

| Lot | Content | Needs | Days |
|---|---|---|---|
| 0 | The open points of §10 settled; this brief updated | — | 0.5 |
| 1 | **Groundwork.** The slot as a component (`screen.reveal.answers`), its data type and `PLUGIN_API_VERSION` in the contracts; the slot's registry of displays; the built-in reveal registered in it as `quizdock.standard` and reading the slot's data only; on the theme wrapper: the missing foregrounds, the motion level and timings; `<qd-option-mark>`; a guard test (a slot's display takes nothing but its data); the content security policy on the split stack | 0 | 4–5 |
| 2 | **Loading.** The manifest's schema (contracts, `schema/`); a backend module: the plugins' storage, install from a zip (checks, sha256), the list, the files served; the setting that allows plugins; the frontend loader (import on need, time limit, errors, `qd-decline`, fallback to the built-in); tests with a plugin that fails in every way | 1 | 4–5 |
| 3 | **Choosing.** The administration's *Plugins* page (installed, enabled, incompatible, errors, install from a file); the host's choice in the lobby settings, the room's record and its event; the console's preview follows | 2, a mock | 3–4 |
| 4 | **The reference plugin and the authors' guide.** #322 written as a plugin against the API, in a repository of its own; the guide (manifest, element, variables, kit, what a plugin may not do) in `docs/` and on the site | 3 | 2–3 |
| 5 | **The store.** `plugins/` in the collection template; the action (validation, zips, `index.json`), its tests; the registration form and the review procedure for code; QuizDock's *Plugins* tab; the site's page and `store.json` | 4 | 5–7 |
| 6 | **More slots**, one at a time: leaderboard, podium, the phone's reveal | 4 | 1–2 each |
| Later | Step types, element kinds and layouts brought by plugins (STEP-MODEL §8, its §11 still open) | — | not estimated |

**Milestones**

- **M1 — A plugin runs** (lots 0–2, 9–11 days): a folder dropped on a test instance replaces the revealed answers
  on the projection, and every failure falls back to the built-in.
- **M2 — Usable without the store** (lots 3–4, 5–7 days more): an administrator installs a zip, a host chooses the
  display, the reference plugin and the guide are published.
- **M3 — In the store** (lot 5, 5–7 days more): plugins are published from a collection and installed from the
  community page.

M1 to M3: 19 to 25 days. The widest uncertainty is lot 1 (how much of the reveal's drawing leans on React context)
and lot 5 (three repositories, and the review procedure).

---

## 12. Out of scope for now

- A plugin that sends anything to the server, grades an answer or adds a step type (STEP-MODEL §8).
- Plugins on the console, in the editor, the dashboard or the administration.
- A sandbox (isolated frames, workers), signed plugins, automatic updates.
- Replacing a whole screen by another frontend; a public, versioned socket protocol (the roadmap's AsyncAPI) would
  be its prerequisite and is a separate subject.
- Paid plugins, ratings, editorial curation.
