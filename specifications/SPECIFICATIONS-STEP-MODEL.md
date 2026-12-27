# QuizDock — The step model (step types, elements, layouts)

> A base sized for **many more step types and many more elements** than today, some of them brought one day by
> **third-party extensions**: each one described once, in a registry, instead of written into every file that meets
> it. A quiz is a sequence of **steps**; a question is a step that takes answers, a slide is a step that takes none.
> It carries the timeline ([SPECIFICATIONS-QUESTION-TIMELINE.md](./SPECIFICATIONS-QUESTION-TIMELINE.md)), the hints
> ([SPECIFICATIONS-HINTS.md](./SPECIFICATIONS-HINTS.md)), the step editor
> ([SPECIFICATIONS-STEP-EDITOR.md](./SPECIFICATIONS-STEP-EDITOR.md)) and replaces the slides' blocks
> ([SPECIFICATIONS-SLIDE-LAYOUTS.md](./SPECIFICATIONS-SLIDE-LAYOUTS.md)).

Status: **delivered** in 0.20.0, the six lots (§10). Third-party extensions (§8) are not built.

---

## 1. Why

Before 0.20.0, what a step type or an element is was spread across the code rather than said once. The list below
describes that former code:

- **Question types**: 27 source files test type names (`type === 'numeric'`, `OPTION_TYPES`, `FIFTY_TYPES`,
  `SCORING_BY_TYPE`…), 32 times in `question-content.ts` alone; the editor, the phone, the projection and the console
  each branch on them. A new type is a hunt through the code.
- **Types that are variants**: `image_choice` is scored as a single or a multiple choice (`scoredAs`), `true_false` is
  a single choice with two fixed options. Underneath, players give one of five answers: one option, several options,
  an order, a text, a number.
- **Questions and slides written twice**: two tables, two sets of media columns (`visual_media_id`… and
  `image_media_id`, `video_media_id`…), two engine states, media logic converted from one to the other
  (`slideSoundMedia`), though they share the editor, the timeline and the media model (STEP-EDITOR).
- **Elements**: the picture, the video, the sound, the progressive reveal, the explanation, the hint and the 50:50 are
  separate fields with separate paths. Their rules are written in the contracts and again in the timeline's + modal;
  their place in time is computed by the step's timeline and again by the quiz's flow; the 50:50 copied the hint's
  path through about forty files.
- **Media references**: a media is held through ten foreign-key slots (`MEDIA_SLOTS`) plus the hint's JSON, which the
  library's usage query reads apart. Each new element with a media adds a slot and a case.
- **Dependencies are handled case by case**: removing the 50:50 clears its struck answers, but removing the picture
  leaves its reveal for the engine to ignore, and a 50:50 on a poll is only refused when saved.
- **Two ways to lay a screen out**: a question places its media by `mediaPosition`; a slide by free blocks (headings,
  texts, columns, a media block) that its ready-made layouts only write. Free blocks cannot be tested for every
  combination, and the projection and the phone each draw them their own way.

## 2. Principles

- **Describe once, read everywhere.** A step type, an element kind or a layout is a descriptor in a registry; the
  validation, the API, the editor, the timelines, the preview, the engine, the scoring, the report and the bundle read
  it. No code outside a descriptor tests a type's, a kind's or a layout's name.
- **One step, its type decides the rest.** Questions and slides are steps of one model; what differs (answers, points,
  numbering) is what the step type declares.
- **Capabilities, not names.** A step type declares what it offers; an element kind or a layout declares what it
  needs. An element works on every type that offers what it needs, the ones to come included.
- **The step is the aggregate.** Its invariants are checked in one place, at its boundary (the contracts' schema,
  shared by the builder and the API).
- **Identify, never arbitrate** (TIMELINE §3) holds for dependencies: what an element loses is flagged, the author
  decides; only an element's own parts go with it.
- **Limited and testable**: a closed set of layouts, each tested on every screen, rather than free composition.
- **Composition over inheritance.** A kind is never a subclass of another: the 50:50 is not a hint with extras.
- **Built-ins are extensions.** QuizDock's own types, kinds and layouts use the same descriptors, registered the same
  way, as a third party's would (§8): what an extension cannot do, a built-in does not do either.

## 3. Step types

- **A descriptor per type**, in `packages/contracts`:
  - its **answer mode** (`answerMode`), one value: `pick` (choosing options), `order` (ordering them), `input`
    (typing a value); none on a slide. The mode fixes the answer's shape, its bounds and how it is graded. The set is
    open: an extension adds a mode under its own namespace (pointing on a picture…);
  - its **configuration**: what the author sets (several right options or one, options as words or media, fixed
    options, a tolerance, accepted answers, a display time for a step without answers);
  - its **phases**: a step with answers reads, opens its answers, shows the answer; a step without shows for its
    display time or until the host moves on;
  - its **scorings** (`standard`, `partial`, `closest`, `lenient`…) and its **defaults** (time, icon, layout);
  - its **capabilities**, derived from the mode and the configuration.
- **The capabilities** (from today's eight question types and the slide, 2026-12-09). A capability can depend on the
  configuration as well as the type: an image choice offers `severalRight` only when several pictures may be right.

  | Capability | Means | Today's types |
  |---|---|---|
  | `answerMode: pick` | answered by choosing options | `single_choice`, `multiple_choice`, `true_false`, `poll`, `image_choice` |
  | ↳ `severalRight` | several options may be right | `multiple_choice`; `image_choice` set so |
  | ↳ `mediaOptions` | its options are media (pictures today) | `image_choice` |
  | `answerMode: order` | answered by ordering the options | `ordering` |
  | `answerMode: input` | answered by typing a value | `text_input`, `numeric` |
  | ↳ `inputType` | the value's type: `text`, `number`, open to more | `text` for `text_input`, `number` for `numeric` |
  | `graded` | has a right answer | every type with an answer mode but `poll` |

  A step **takes answers** (numbered, scored) when it has an answer mode. Room on the screen is not a capability: it is
  the layout's (§5).
- **Risk, the hybrid type**: one answer mode per step leaves out a type that mixes two, such as a choice with a free
  "other" field. Such a type becomes its own mode, with its own answer shape; the risk is accepted (2026-12-09).
- **Numbering, scores and statistics** count the steps with an answer mode: a slide is never numbered, scored nor in a
  question's statistics, as today, because its type says so.
- **The public names stay**: `single_choice`, `image_choice`, `true_false`… are what the bundle, the store and the
  editor say, and `slide` joins them. Each is a descriptor over a mode and a configuration: `image_choice` is `pick`
  with media options.
- **The answer's data follow the mode**: the options and the accepted answers keep their tables, generic per mode;
  a type's own settings (a tolerance, a numeric target…) sit in its typed configuration.
- **A type's components** (frontend registry): its fields in the editor, its answer control on the phone, its reveal
  on each screen, its line in the report.

## 4. Elements

- **A descriptor per kind**, in `packages/contracts`, for every step type:
  - its **channels**: visual, audio, or both (TIMELINE §2, one element, one shape);
  - its **anchor in time** and its offset (§6);
  - **where it is allowed**: the **capabilities** it needs from the step type;
  - its **dependencies** (§6) and its **exclusions** (one visual per step, never a video and a sound together…);
  - its **data**, as a schema: a media, words, settings, marks on the options;
  - the **layout zone** it goes to (§5);
  - whether it **costs points** (a penalty) and is **turned off by the host's hints switch**.
  - its **trigger** — `scheduled` (by its anchor), `host` (by the host's hand) or `participant` (each player asks)
    — and its **audience**, `room` or `participant`. Every kind today is scheduled for the room; a hint each player
    asks for alone (decided 2026-12-11 to keep possible) is then a kind, or a hint setting, with no change to the
    model: the engine keeps its state per player and the penalty reads that player's own time.
- **Today's kinds** become entries; what each needs (2026-12-09):

  | Kind | Needs | Anchor |
  |---|---|---|
  | `image` | a free media zone in the layout; no other visual | the step's start |
  | `video` | a free media zone in the layout; no other visual, no `audio` | the step's start |
  | `audio` | no `video` | the step's start |
  | `reveal` | an `image` (a part of it) | the answers' opening |
  | `explanation` | `graded` | the answer shown |
  | `hint` | an answer mode | the answers' opening |
  | `fifty` | `answerMode: pick` and `graded`; two wrong options at least, one left unstruck | the answers' opening |

  No kind names a type: a `true_false` has one wrong option, so the 50:50's own rule leaves it out, where a list of
  types (`FIFTY_TYPES`) does today.
- **A kind's components** (frontend registry): its icon and colour token, its fields in the timeline's drawer, how it
  draws on the projection, the phone and the console, its column in the report, its moment in the editor's preview.
- **Hints are a family of kinds**: one engine path for all (a scheduled reveal, one `question:hint` event carrying the
  kind, the penalties added up and capped at 100 %, what was lost split by kind). The room vote (HINTS §3, lot 3) is
  then written once, for every hint kind.

## 5. Layouts

- **A layout is a descriptor**: a fixed arrangement of named **zones** (title, text, media, answers, columns…), drawn
  for each screen (projection, phone, console preview), with the step types it suits. An image choice's layouts have
  no media zone, its options taking the screen: that is why it holds no picture or video of its own.
- **A zone has a role and a content**: a rich text (the one field of SLIDE-LAYOUTS §2a, variables included), the
  step's visual element, the answers. A zone accepts only the content its role allows; the layout says which zones
  are required.
- **The step stores its layout, its media position and its zones' content**, nothing else about placement: no free
  blocks, no nesting.
- **Two axes, decided 2026-12-09**:
  - the **layout** arranges the content: for a question, its prompt and its answers; for a slide, the ready-made
    arrangements of SLIDE-LAYOUTS §3 (title, title and text, columns, section, quote, welcome…);
  - the **media position** is one setting shared by every layout and every step type: `top`, `bottom`, `left`,
    `right`, `behind`, `alone`. It is written once, not repeated in each layout.
- **Media options choose their arrangement**: a step whose options are media (`mediaOptions`) picks how they sit —
  automatic, one row (pictures taller than wide), one column (panoramas), or the two-column grid every answer uses
  today (#92). Automatic reads the pictures' shape. The phone's tiles, colour and shape only, take the same
  arrangement, so an answer still sits at the same place in the room and in the hand.
- **Tested as a grid**: each layout, with each media position, has its render tests on every screen and at the sizes
  the screens use, its zones empty, filled and overfull (the shrinking rule: the secondary gives way, never the main).
- **The blocks are deprecated, kept as a legacy fallback**: a slide written with blocks keeps them and is drawn by
  them, as today; new slides take a layout. The blocks are not converted, and go at v1.0.

## 6. Dependencies

- **Existence**: a kind declares what it needs: another element (`reveal` needs `image`), a capability of the type
  (`fifty` needs `answerMode: pick` and `graded`), a condition on the step (at least one wrong option left
  unstruck). These are named rules (*specification* predicates), each used by the schema, by the + modal to say why
  a kind is refused, and by the timeline to flag what broke.
- **When a need goes away**:
  - an element's **own parts** go with it: the reveal with its picture, the struck marks with the 50:50; a part is
    declared by its kind;
  - an **element in its own right** stays and is flagged on the timeline (a 50:50 whose question became a poll): the
    author removes it or changes the step back. A flagged element blocks publishing, as an issue does today.
  - a **layout** whose required zone lost its content (a media layout without a visual) is flagged the same way.
- **In time**: each element is placed by an anchor and an offset. An anchor names a phase of the step (its start, the
  answers' opening, the answer shown) or another element (its start or its end). The first version accepts the
  phases only (2026-12-09): no element needs another yet, and the anchor's shape already holds both, so allowing
  elements later migrates nothing. The positions are computed once, in the order of the anchors (a
  topological sort; a cycle is refused), for both timelines, the preview and the engine. This is the begin/end
  model of W3C SMIL and a Gantt chart's finish-to-start links.
- **The engine schedules the same graph**: each timed element is a deadline of the step, which fits HARD-ENGINE-1
  (deadlines in Redis picked up by a scheduler, ROADMAP §4) instead of one in-memory timer map per kind.

## 7. Storage and formats

- **One table of steps**, `step`: its quiz, its order, its type, its typed configuration, its layout and its zones'
  content, its background and text settings. It takes over from `question` and `slide`; a slide's anchoring before
  a question (`before_question_id`) becomes the step's order. A step keeps the id of the question or slide it comes
  from, so every reference already made stays true. The answers' tables (`answer_option`, `accepted_answer`) and
  the archive's (`answer_log`, `question_result_stat`) gain a `step_id`, the same value; their `question_id`
  is no longer written.
- **Expand, then contract** (SPECIFICATIONS-ROLLBACK: a drop only of what the window's oldest release marked
  `@deprecated`). The migration leaves `question`, `slide` and the `question_id` columns in place, marked
  `@deprecated`, frozen: no code reads or writes them, and their media keys are `ON DELETE SET NULL`, so a stale
  row never holds a media back. They are dropped by a migration of their own once the window has passed; the code is
  the same either way.
- **While the frozen tables stay**, the `down.sql` rebuilds them from the steps and an upgrade again rebuilds the
  steps from them: what a question or a slide cannot hold does not survive that round trip, a step's layout apart
  (kept on the ghost). A release that stores more — a step type outside the question types, a kind of element they
  have no column for, several elements of one kind — ships a migration whose `down.sql` says what becomes of it.
- **One table of elements**, `step_element`: its step, its kind, its anchor and offset, its order, its data (JSON
  validated by the kind's schema) and its media as one foreign key to `media_asset`.
- **The media usage reads one slot**: the media columns and the hint's JSON collapse into `step_element.media_id`
  (with the cover, the options, the themes and the texts, which stay).
- **A migration converts** every quiz: questions and slides into steps, their media, `media_style`,
  `answer_explanation`, `hint` and `fifty` into elements, `media_position` into layouts; a slide's blocks are carried
  over as they are (the legacy fallback, §5). Its `down.sql` rebuilds `question` and `slide` from the steps, so a
  rollback finds what was edited after the upgrade (ROLLBACK).
- **The bundle**: version 11 is this model; an import reads versions 1 to 10 (10 being the 50:50's) and converts
  them. The store's templates follow through their bundles.
- **Archived sessions** keep their frozen snapshot: the snapshot carries a version, and one upcaster per version
  brings an old one to the current shape for the report. Nothing archived is rewritten.

## 8. Extensions

Not built in the lots below, but every lot keeps the door open:

- **Open registries**: step types, element kinds and layouts are registered at run time, not closed in a
  compile-time list. An identifier is namespaced (`quizdock.fifty`, `acme.hotspot`); QuizDock's own sit under
  `quizdock`.
- **Data, not code, where it can be**: a descriptor's schema, capabilities, anchors, zones and rules are declarative
  (JSON Schema and named rules), so the API, the bundle and an instance without the code can still read and check
  them.
- **A versioned manifest** per extension: its identifier, its version, the API version it targets, what it registers;
  each kind's data carry the version of its schema, with the extension's own upcasters.
- **Nothing lost without the extension**: a step, an element or a layout whose extension is missing is kept as it is
  in the database, the bundle and the snapshot; the editor shows it as unavailable and the quiz cannot be presented,
  but saving, exporting and importing never drop it.
- **Where third-party code runs** is the extension model's main decision, left open on purpose (§11): in the browsers
  only, grading with declarative rules QuizDock provides, or on the server too, sandboxed, with a grader of its own.
  The lots keep both ways open: the engine grades through one interface per answer mode, whoever provides it.

## 9. Patterns

- **Registry of descriptors** (*Strategy*, *Type Object*), open at run time: the way block editors (TipTap, Lexical,
  Gutenberg) and their plugins let a new block declare its schema, rendering and toolbar.
- **Discriminated unions** for the built-ins' TypeScript types, over an open set: an unknown identifier is a known
  case (kept, shown as unavailable), never an error.
- **Specification**: named, composable rules, shared by validation, the + modal and the timeline.
- **Aggregate** (DDD): the step's invariants at its boundary.
- **Temporal anchors and a dependency graph** (SMIL, Gantt): positions from anchors, in topological order.
- **Templates with slots** for the layouts: a closed set of arrangements, content by named zone.
- **Upcasting**: old bundles and old snapshots brought to the current shape on read.
- Not used: an entity-component-system (too heavy for a few dozen kinds), a rules engine (rules hidden from the code),
  class hierarchies between kinds, free composition of blocks.

## 10. Lots

Each lot is a branch merged into `dev` once green, the screens unchanged until lot 6.

1. **The registries in the contracts**: step type, element kind and layout descriptors, capabilities, rules, anchors
   and the placing in time; the schema, the + modal and both timelines read them.
2. **The engine and the scoring** read the step types (answer modes, phases): one lifecycle for questions and slides,
   the hint family, one `question:hint`.
3. **Storage**: `step` and `step_element`, the typed configuration, the layouts, the migration and its `down.sql`,
   the media usage.
4. **Formats**: bundle 11 on the model, imports of 1 to 10, the snapshot's version and its upcasters, the report.
5. **The layouts**: their components per screen and their tests; the blocks kept as the legacy fallback.
6. **The frontend registries**: the editor's fields, the live components, the report's columns.

## 11. Open questions

- Where third-party code may run: the browsers only, or the server too (grading an answer mode of its own). Proposed
  answer, grading on the server by a QTI 3 engine, third-party interactions in the browsers: [SPECIFICATIONS-ANSWER-MODEL.md](./SPECIFICATIONS-ANSWER-MODEL.md) (draft). Not to
  be settled in haste; nothing in the lots may close either way.
