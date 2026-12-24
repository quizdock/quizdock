# QuizDock — The answer model (QTI 3)

> QuizDock adopts **QTI 3** (1EdTech Question & Test Interoperability) as the canonical format of its assessment
> content. The QTI engine sits behind an internal interface that depends on no library. The game logic stays
> QuizDock's own.
>
> It refines the step types of [SPECIFICATIONS-STEP-MODEL.md](./SPECIFICATIONS-STEP-MODEL.md) §3 and answers its
> open question §11 (where third-party code may run).

Status: **draft** (2026-12-23). Direction validated. Lots 0 to 7 done: every question is stored, graded and played
from its QTI item, through the adapter ([docs/qti.md](../docs/qti.md), with the conformance matrix).

---

## 1. Why

The step model removed the type names from the code; it kept the opinion of a choice quiz. A step type is a set of
switches over three answer modes (`pick`, `order`, `input`), each written by hand end to end: its grader
(`game/scoring.ts`), its key (`answer_option.is_correct`, `correct_order_index`, `numericValue`, `accepted_answer`),
its reveal (`correctOptionIds`, `correctValue`), its screens. A point on a picture, pairs to match or a slider fit
none of them, and each new mode is one more pass through the engine, the editor and the screens.

Assessment engines solved this long ago, and wrote it down: QTI separates the **response** (its shape), the
**interaction** (how it is given) and the **response processing** (how it is graded). Following the standard to the
letter, rather than borrowing its ideas, gives QuizDock a model already thought through, a vocabulary others know,
and QTI packages to import from and export to (Moodle, Canvas, TAO…).

## 2. Three layers

| Layer | Holds | Owned by |
|---|---|---|
| **QuizDock domain** | sessions, participants, points and speed, timing, hints, 50:50, layouts, the timeline, the live reveal, extensions, history | QuizDock's model, as today |
| **QTI assessment** | a question's prompt, interactions, response declarations, correct responses and mappings, response processing, feedback, metadata | a QTI 3 item (XML) |
| **QTI runtime adapter** | parsing, validation, a candidate-safe item, scoring | an internal QuizDock interface; a library behind it |

- **The game stays out of QTI.** QTI standardises assessment content and its exchange, not a live quiz. Points with
  speed, a hint's penalty, the 50:50, a layout, the room's reveal are not written into the item.
- **The adapter is the border.** The domain and the screens see QuizDock types only; no library type crosses it.
  Replacing the library touches the adapter, never the domain nor the data.
- **Built-ins and extensions alike**: QuizDock's eight question types are QTI items like any other (§5).

## 3. Decisions

| Subject | Decision |
|---|---|
| Canonical format of questions | QTI 3 XML (`qti-assessment-item`) |
| Grading | on the server only |
| Parsing and validation | the adapter (a library behind it) |
| Grading interface | an internal QuizDock API |
| Live rendering | QuizDock's React components |
| Game data | QuizDock's own model, apart |
| Import and export | QTI 3 packages |
| Non-standard features | explicit QuizDock extensions (§6) |
| Replacing the library | possible without migrating the domain |

**Conditions on XML as the source of truth** of a question's assessment content:

1. **Validated** on import and on every change, at the step's boundary (STEP-MODEL §2: the step is the aggregate).
2. **Nothing lost in silence**: what QuizDock does not support is kept as it is, or flagged as not exportable; never
   converted with a loss.
3. **The server keeps the full item, confidential.** A browser receives only what it needs to show the question and
   take an answer: no correct response, no mapping, no response processing, nothing to deduce them from. The
   adapter derives this **candidate-safe** view; the full item leaves the server only at the reveal, and then only
   the correct response (as today for the numeric target and the accepted answers).

## 4. The QTI items, as QuizDock uses them

- **Response declaration** (`qti-response-declaration`): its cardinality (`single`, `multiple`, `ordered`) and base
  type (`identifier`, `string`, `float`, `integer`, `point`, `pair`, `directedPair`…), its correct response, its
  mapping or area mapping. An answer is checked against it before anything else; an answer outside it is refused,
  never graded 0 in silence.
- **Interactions**: `qti-choice-interaction`, `qti-order-interaction`, `qti-text-entry-interaction`, and those to
  come (`qti-match-interaction`, `qti-hotspot-interaction`, `qti-select-point-interaction`,
  `qti-slider-interaction`…). Each has QuizDock React components: the phone's control, the reveal on the projection
  and the console, the editor's fields (today's `InteractionLive` and the editor's registry, keyed by QTI
  interaction).
- **Response processing**: the standard templates (`match_correct`, `map_response`, `map_response_point`) or a
  processing of its own written with QTI's operators. It sets the item's `SCORE`; QuizDock reads it as a **credit**,
  0 to 1 (the score over the item's maximum). Points stay QuizDock's: base points, speed, the hint's penalty and the
  points mode apply to the credit, the same for every item (SPECIFICATIONS.md §5).
- **Feedback** (`qti-modal-feedback`) can carry today's explanation; to settle when the explanation element moves
  (STEP-MODEL §4).
- **Portable Custom Interactions** (PCI) are QTI's own way to bring an interaction from elsewhere: the standard
  route for an extension's interaction (SPECIFICATIONS-PLUGINS, later).

## 5. Today's types as QTI items

| Type | Interaction | Response | Processing |
|---|---|---|---|
| `single_choice` | choice, `max-choices="1"` | single identifier | `match_correct` |
| `multiple_choice` | choice | multiple identifier | `match_correct`; `partial`: `map_response` |
| `true_false` | choice, two choices | single identifier | `match_correct` |
| `image_choice` | choice, choices as images | single or multiple identifier | as the choice it is |
| `ordering` | order | ordered identifier | `match_correct`; `partial`: a processing of its own (share in place) |
| `text_input` | text entry | single string | `map_response` over the accepted texts; `lenient`: QuizDock extension (§6) |
| `numeric` | text entry, numeric | single float | `qti-equal` with an absolute tolerance; `closest`: QuizDock extension (§6) |
| `poll` | choice | single identifier | none: no correct response, no `SCORE` |

`scoring`, `multiSelect`, `numericTolerance`, the options' `is_correct` and `correct_order_index`, the accepted
answers: they all become the item's. The public names stay in the editor and the bundle, as presets that write an
item.

## 6. QuizDock extensions

What QTI does not say, said explicitly, never hidden in a standard element:

- **`closest`** (the numeric ranking at the reveal) compares the participants with one another: a room's processing,
  not an item's. QuizDock settles it at the reveal from every answer and the item's correct response (as
  `isDeferred` and `rankClosest` do today). A lone answer is graded by its relative error: 100 % within the
  tolerance, 75 % up to 5 % off, 50 % up to 10 %, 30 % up to 25 %, 10 % beyond; a target of 0 has no relative
  error, only an answer within the tolerance earns more than 10 % (decided 2026-12-22, shipped on dev).
- **`lenient`** (typos tolerated in a text) has no QTI operator: a `qti-custom-operator` under QuizDock's class, which
  another engine ignores (the answer then needs to be exact).
- **The host's marking** (a drawing, a free answer): QTI's `external-scored="human"` on the outcome; QuizDock asks
  the host at the reveal. It cannot be presented in an auto-paced game.
- **The 50:50** reads the item: a single-identifier response with a correct response and two wrong choices or more.
- **An export** carries these as QTI allows (custom operators, QuizDock metadata); the conformance matrix (§7) says
  what another engine makes of them.

## 7. The conformance matrix

QuizDock keeps its own matrix, in [docs/qti.md](../docs/qti.md): a library's conformance does not make the integration's. For
each QTI interaction, and each processing template:

| Interaction | Import | Validate | Render (live) | Grade on the server | Export without loss |
|---|---|---|---|---|---|

A cell is true only when a test proves it. The editor offers what is renderable and gradable; an import keeps the
rest and says it cannot be presented (condition 2).

## 8. Storage, formats, statistics

- **The item** is stored whole, as XML, with the step (one column; the step model's `step` table keeps the domain).
  Its media are referenced as today, one slot per media, so the media usage keeps reading one place.
- **The candidate-safe view** is derived, never stored apart: it cannot drift from the item.
- **The snapshot** freezes the full item (server side) and the safe view (sent at the start); it gets a new version
  and an upcaster. Archived sessions are never rewritten.
- **The bundle** carries the items; a QTI 3 package is a second door, in and out.
- **Statistics read the answers, never the key.** The verdict is frozen in the log when the step is played
  (`answer_log.is_correct`, `points_awarded`), and the log gains the **credit** (0 to 1). A derived table, one row
  per answered value, comes when a screen needs it, rebuildable from the log.
- **Expand, then contract** (SPECIFICATIONS-ROLLBACK): the old columns stay frozen and `@deprecated` for the window;
  the `down.sql` rebuilds them from the items QuizDock's presets can express, and says what becomes of the others.

## 8 bis. Lot 2: the storage plan (validated 2026-12-23; done)

Checked on the code and on `qti3-core` 0.14.0 before writing it. It departs from §8 on three points, marked **≠ §8**.

**Where each fact lives**

| Fact | Home |
|---|---|
| Prompt, choices' texts and order, key, tolerance, partial, lenient, accepted answers | the item (`step.item`, XML, text column) |
| A choice's colour, shape, 50:50 strike, picture (its foreign key, one media slot) | `answer_option`, one row per choice, for good |
| Time, points mode, `closest` (a room's rule), media, hint, layout | `step` and `step_element`, as today |
| `step.prompt` | derived from the item, written with it: the lists and the media usage read it |

- **An accepted answer keeps its author's spelling** in the item; `quizdock.normalize` applies to both sides. Today's
  generated items hold the normalised texts only, which would lose it.
- **A picture is referenced** as `media/<asset id>`, never by its URL.
- **Texts are read from the content nodes.** The library's `prompt` and `text` collapse spaces and line breaks, and
  give an empty choice its identifier; the nodes give the text as written.
- **A preset is recognised by writing it again**: an item is one of QuizDock's presets when reading it, then writing
  it, gives the same XML. Any other item is kept whole and never rewritten through a preset (condition 2).

**Drafts.** A choice question without options is not valid QTI, but the library still reads it. What is stored must
be **readable**; what is played must be **valid**: the draft / ready split the editor already has.

**The migration: expand only**

- `step.item` (nullable text) and `answer_log.credit` (nullable decimal: 1 where the answer was right, NULL where the
  log cannot tell).
- **≠ §8: the old columns are still written**, not frozen: `answer_option.text`, `is_correct`, `correct_order_index`,
  `alt`, `accepted_answer` and the numeric fields of `step.config` are written from the item in the same transaction,
  marked `@deprecated` once 2c no longer reads them (ROLLBACK §3, *a column no longer read stays, still written*). Freezing them would need a
  `down.sql` that parses XML in SQL.
- **Items are written by the app, not by SQL**: a pass at startup writes the missing ones, in batches. An
  interrupted pass resumes; nothing waits for it. From 2c on, one still missing is written from its rows when read.
- **`down.sql` empties `step.item`** for today's types. The older release finds its columns up to date and may edit
  them; an upgrade again writes the items from what it left. Nothing is lost either way. A type the columns cannot
  hold (lot 5) settles its own rollback in its own migration.
- **The drop** of the old columns is a later migration, once every release of the window has the mark.

**Snapshot**: each question gains its item, grading reads it; the fields the screens read stay until lot 3. **≠ §8: no
new version**: the item is an addition, and a snapshot without one (a game in progress across the upgrade, an
archive) has the fields to write it from. The version rises when lot 3 takes fields away. After a rollback, the older
release finds all its fields.

**≠ §8: the bundle stays at version 11.** Lot 2 stores nothing version 11 cannot say, and an instance refuses a version
it does not know: raising it now would shut older instances out of the store's new quizzes for no gain. It rises with
the first question it cannot hold (lot 4 or 5).

**Steps**, each merged once green:

| Step | Contents | Changes the data |
|---|---|---|
| 2a | **Done** (2026-12-23). Reading an item back into a question; the write-read-write test over the presets, drafts and shipped samples | no |
| 2b | **Done** (2026-12-23; on the development database, 258 items out of 258 say what their columns say). The migration and its `down.sql`; every write path writes the item and the old columns; the startup pass; the log's credit | adds |
| 2c | **Done** (2026-12-23; the eight types played through a real server, the old columns made wrong on purpose). The item is read: editor, export, copy, store preview, snapshot, grading | no |

2b can ship without 2c: the item is then written and compared, not yet trusted.

**Proof expected**: the rollback check (upgrade, down, upgrade again) on seeded quizzes; for each question, the item
read back equals its rows; today's scoring and engine tests unchanged; a copy of a real database migrated, item and
rows compared one by one, before 2c is merged.

## 8 ter. Lot 3: the live contract (validated and done 2026-12-23)

**Today** a live question assumes options: `question:start` sends `options` and `multiSelect`, `question:reveal`
sends `correctOptionIds` or `correctValue` by type, and a count by option or by right and wrong. The screens find the
rest from the type's name (`capsOf(question)`). A match or a hotspot fits nowhere. 21 files on each side read these
fields, and 32 test files.

**What is sent instead**

| Message | Gains | Loses |
|---|---|---|
| `question:start` | `interaction`: the item's candidate view (kind, prompt aside, choices, their pictures, areas or sides, how many may be picked), its response's cardinality and base type, and whether it is graded | `options`, `multiSelect` |
| `player:submit` | nothing: a text, a number, or a list of either already says every base type | nothing |
| `question:reveal` | `correct`: the right values, in order when the order counts; `tally`: how many answered, how many were right, and the count of each value where values can be counted | `correctOptionIds`, `correctValue`, `distribution` |
| `game:outline` (the console alone) | `correct`, the same shape | `correctOptionIds` |

- **`type` stays**, for what is said to people (its name, its icon, its rules line). No screen decides on it what to
  draw or to send.
- **A choice keeps its colour and shape** beside the item's words, where it has them. An interaction without tiles
  has none.
- **Choices are named as the item names them** (`C_…` for a preset). A hotspot or an imported item has identifiers of
  its own, so this is the one naming that fits all. An archived session keeps the names it was played with, its
  answers and its snapshot alike: old histories read as before.
- **QuizDock's own stays apart**: `closest` (the room's ranking), the hint, the 50:50, `yourResult`.

**On the server**, the payloads and the tally come from the item through the adapter: no branch by answer mode is
left in the engine. An answer that does not fit the item is **refused**, where it is graded 0 today (§3); no screen
sends one.

**On the screens**, the registry of answer modes is keyed by the interaction's kind (`choice`, `order`, `textEntry`):
the control on the phone, the reveal on each surface. A kind without a component says so, on every screen, and the
game goes on. The editor's previews build the same payload.

**The snapshot** gains the interaction and the right values, and keeps its old fields, still written: an older
release reads them after a rollback, for a game in progress and for the history's labels. As in lot 2, a snapshot
without the new fields has the old ones to write them from.

**A page left open across an upgrade** would read messages it does not know: a phone in a game in progress, a
projection. The server says its version on each connection; a live page of another release reloads itself once and takes
its place back, as after any reload (`game/page-version.ts`, docs/live-session.md). The pages open during the upgrade
that brings this do not know it: they are reloaded by hand.

**A bug this fixes**: *N / M found it*, on the projection and the console, adds up ticks. On a multiple choice with
two right options that four people all found, it says 8 / 8. `tally` counts people.

**Steps**, each merged once green; no release between 3a and 3c:

| Step | Contents | Seen |
|---|---|---|
| 3a | **Done** (2026-12-23). Contracts and server: the new fields beside the old ones, from the item; the refusal; the snapshot | nothing |
| 3b | **Done** (2026-12-23). Screens and previews read the new fields; the registry by interaction; the *found it* count | the count, on multiple choices |
| 3c | **Done** (2026-12-23). The old fields leave the messages; the reload on another version; the plugins' brief (`screen.reveal.answers`, `interactions`) follows; a choice's share is of the people | the shares, on multiple choices |

**Proof expected**: the same eight-type game as lot 2's, with the same scores; the live screens compared before and
after, phone, projection and console, in a browser, for each type; and a `match` and a `hotspot` put in a test game's
snapshot, played to the reveal by a server that has no code naming them.

**Left out**: drawing a match or a hotspot (lot 5), and creating one (lot 4).

## 8 quater. Lot 4: the editor by interaction, QTI in and out (done 2026-12-24)

Checked on the code, on `qti3-core` 0.14.0 and on what the other tools publish (2026-12-23). It departs from the
sections above on three points, marked **≠**.

**What was found**

- **The answer mode is still named in 16 files** outside its tests (`answerMode`, `inputType`). A new interaction
  would add a branch to the item's writer and reader (`preset-item.ts`), the completeness rules
  (`question-content.ts`), the form and its preview.
- **Few tools write QTI 3.** TAO's product pages say 2.2 and 3.0, in and out. Canvas's community documentation says
  1.2 and 2.1; Moodle's own export has none. The library refuses a 2.x item (`qti.root`).
- **Our text items are worth nothing elsewhere as they are stored.** They compare with `quizdock.normalize`; an engine
  without it gives 0 to every answer, the right one included (tried). The same question with QTI's own mapping
  (`map_response`, case ignored) is graded right.
- **The library reads a package**: manifest, items, test order, media. It neither resolves nor loads an external
  entity.

**4a. One entry per interaction.** A step type says its interaction (`choice`, `order`, `textEntry`) and its base type in
place of its answer mode. Each place that knows an interaction holds one entry for it, as the live screens do since
lot 3: its completeness rules (contracts), its writing and reading as an item (server), its fields and its preview
(editor). A guard test refuses an interaction's name tested elsewhere.

- **≠ §4: the server keeps writing the item**, not the editor. The editor sends fields; no XML and no second
  validation in the browser.
- The API, the bundle and the MCP brief do not change: the public type names stay.

**4b. Import.** The *Import* button also takes a QTI 3 package (a zip with `imsmanifest.xml`) or a lone item. It makes a
draft quiz, its questions in the test's order, and a report, as the Kahoot import does.

- **≠ §3 (condition 2) and §7: an imported item becomes an ordinary question, or is not imported** (settled
  2026-12-23). Three cases:
  - a QuizDock type says all of it: an ordinary question, edited like any other;
  - only its grading differs (*york* worth half a point): imported with the nearest grading, and the report says what
    changed, question by question. The import is a draft its author reads anyway;
  - it cannot be asked as it is (an interaction not available yet, several interactions in one item, a formula, values
    drawn at random): not imported, named in the report with the reason. Keeping it would bring ghost questions into
    the lists, the bundle and every rollback, for a file its author still has.
- **What does not change the question is dropped and said**: feedback by choice, shuffling, metadata. One feedback for the whole
  item becomes the explanation. Bold, italics, lists and code become Markdown.
- **The item's picture or sound** goes to the question's media, its choices' pictures to an image choice. Nothing is
  fetched from the network: a media outside the package is a reason not to import the item.
- **The file is hostile until read**: today's archive limits, no DTD, the media checked by content as any upload.

**4c. QTI 2.1 and 2.2 at the door.** The elements are renamed to QTI 3's and the item goes through 4b; QTI 3 stays the only
format stored (settled 2026-12-23). What has no counterpart is refused by name. QTI 1.2, another model altogether,
stays out. Tried with a throwaway converter on 1EdTech's 57 public 2.2 examples: 45 are read, each with the
interactions and the best score of its official QTI 3 version; 3 fail on their rubric blocks; the library refuses the
other 9 in QTI 3 too. Not tried yet: 2.1, and files exported by TAO or Canvas.

**4d. Export.** Beside today's export, *QTI 3 package*: a test in the quiz's order, one item per question, the media.

- **≠ §6: an export speaks standard QTI alone.** The accepted texts are written as a mapping, `lenient` as exact
  texts, `closest` as its target and tolerance. The stored item keeps QuizDock's operators.
- **Before downloading, it says what stays behind**: slides, times, points, hints, 50:50, layouts, theme; and, for
  this quiz, the questions whose grading another tool will apply more strictly.
- Our own import gives back the same question, what stays behind apart.

**Data**: no migration, the bundle stays at version 11, nothing to undo on a rollback: everything stored is one of
today's questions.

| Step | Contents | Seen |
|---|---|---|
| 4a | **Done** (2026-12-24). One entry per interaction: contracts, server, editor | nothing |
| 4b | **Done** (2026-12-24). Import of a QTI 3 package, its report | the import |
| 4c | **Done** (2026-12-24). Import of QTI 2.1 and 2.2 | more files accepted |
| 4d | **Done** (2026-12-24). Export as a QTI 3 package | the export's choice |

The report and the export's choice are shown as a mock before they are built.

**Proof expected**: 4a, the editor's payload and the stored item of each type identical before and after, and an
interaction added by a test alone, from the form's fields to the stored item, with no other file touched; 4b and 4c, public sample packages
(1EdTech's, TAO's) read, each item imported or named in the report, none missing from both; 4d, the eight types
exported and imported again unchanged, the package validated by the library, and each item graded right with QuizDock's
operators taken away.

**Left out**: a new interaction (lot 5), QTI 1.2, importing a test's sections and rules, a question bank.

## 8 quinquies. Lot 5: the match, from the editor to the game (done)

The first type QuizDock did not have. It proves the model: one entry per registry, and what the plan below adds around
it (the storage of a new type, its way back, its bundle).

**The question.** `matching`: 2 to 6 pairs, a text on the left, its text on the right. Each left goes with one right.
The participants see the right column mixed.

- **Graded by pair** (`map_response`), or all or nothing, as an ordering: *partial* is the default here, one wrong pair
  always bringing a second one.
- **Left out for now**: pictures in a pair, extra texts on the right, two lefts for one right. QTI says them all; a
  later release can.
- No 50:50: there is no wrong option to strike. The hint works as elsewhere.

**Where each fact lives**

| Fact | Home |
|---|---|
| Both texts of each pair, the key, the grading, the order of the right column | the item |
| A pair's colour and shape | `answer_option`, one row per pair, its left text beside as for every type |

- **The right column is mixed when the item is written**, once: every screen then shows the same one, and the live
  messages say nothing of the key. Never each in front of its own, except between two pairs: always crossed would tell
  the answer.
- **No column is added.** The item is the only home of the right texts: a `matching` question without its item cannot be
  rebuilt from its rows, so the application never empties it.

**On the way back** (ROLLBACK §3): an older release does not know the type. The migration's `down.sql` makes the question a
slide with its prompt, and keeps its type and its item in ghost columns; an upgrade again gives the question back. An archived session that played one keeps its figures there; the detail of
a participant's answers shows a match's by its raw names until the upgrade.

**The bundle rises to version 12** for a quiz that has a match, as items or as steps, and stays at the version it needs for the others: an
older instance refuses the first and still reads the rest. The JSON Schema, the format guide and the MCP brief
follow.

**On the screens** (a mock compares two ways of answering on a phone): the projection shows both columns, the left in the
answers' colours; the reveal puts each right beside its left, in its colour, with how many found that pair.

**Steps**, on one branch: the type shows in the editor as soon as it exists, so nothing is merged before 5c.

| Step | Contents |
|---|---|
| 5a | Contracts and server: the type, its item written and read, the migration and its way back, the history's words |
| 5b | Live screens: the phone's control, the projection, the console, the reveal |
| 5c | Editor: the pairs, the preview; bundle version 12, schema and guides |
| 5d | Import: a QTI match of one to one, 6 pairs at most, becomes one. The export, thought to have nothing to add, wrote a match's texts in the wrong place |

**Beside the plan**: an answer partly right says so on the phone, no longer *Missed*, for every type that gives a part of
the points; the title of an exported item is its question alone.

**What a new interaction cost.** One entry in each registry (the type, the interaction, its preset, the live screens,
the editor's model and fields), as expected. Beside them, what no registry holds: the option's new field on its way
from the form to the item (the contract, the API's shapes, the bundle), the format's version and its guide, the
migration, an icon, a colour, the texts. A plugin that adds an interaction with fields of its own meets the same list:
the field has to become generic first.

**Proof**: a match written in the editor, played on real screens, exported in both formats and imported again; its
export accepted by the official schemas; the eight other types write the same rows and items as before on 6,000
generated questions; the rollback check undoes the migration and brings the questions back; of twelve public match
items, the one that goes one to one with texts alone is imported, the others left with their reason.

## 8 sexies. Lot 6: an interaction's own fields (done)

The match showed what was left closed: its one field of its own, the text on the right, was written by hand in seventeen
files between the form and the item. An interaction must be able to declare its fields once, with nothing to change on
their way. The match is the first case; nothing changes on a screen.

**Two sorts of fields**

- **Shared fields** stay as they are: `isCorrect`, `correctOrderIndex`, `acceptedAnswers`, the number and its tolerance.
  They have columns, released formats and an older release that reads them. Any interaction may use them by name, as
  today.
- **Own fields**: what one interaction alone has. Declared in its descriptor, for an option (a pair's other side) or for
  the question (a cursor's two bounds).

**Declared once**, as data (STEP-MODEL §8): a name, what it is on (`option` or `question`), a kind, its limits. Two
kinds to begin with, `text` (Markdown) and `number`; others (an area on a picture, a choice in a list) come with the
interaction that needs them. The kind says how a value is checked, cleaned, written in a bundle with its pictures' paths,
and recognised as empty. What a question still needs to be played stays in the interaction's `missing`.

**Carried in one place, `fields`**, on the option and on the question, with the same shape everywhere: the form, the API,
the server, the bundle.

```json
{ "text": "France", "color": "green", "shape": "square", "fields": { "match": "Paris" } }
```

- A field the interaction does not declare is refused, never dropped in silence.
- **The match's text moves there too**, in the bundle as well: `"match": "Paris"` becomes `"fields": { "match": "Paris" }`.
  A name of its own at the top for QuizDock's interactions, and `fields` for the others, would be two paths, the second
  one never used by QuizDock. It was free to change: no release had written version 12 yet.
- **The item stays their only home**: no column, no migration, and the same item for the same question as today.
- **What the interaction settles by itself** (the mixed order of the right column) is not a field: its preset sets it when
  the question is written, and neither the API nor the bundle shows it.

**What moved to the interaction's own entry**, tested by name elsewhere before:

| Before | Now |
|---|---|
| The right column mixed in `question-data.ts` | its preset |
| A match's texts put in order, and its best score counted, in `item-export.ts` | its preset; the size of the item's key |
| Version 12 asked for because options go in pairs | asked for by a type with own fields |
| The second input, its labels, "France → Paris" in the lists (three frontend files) | its editor and its model |

**Not in this lot**: the list of types stays closed (it opens with the loading of plugins), the interactions are not
moved into modules of their own (the next step), and an import still refuses a type it does not know.

**Steps**, on one branch:

| Step | Contents |
|---|---|
| 6a | Contracts and server: the declaration, the kinds, `fields` from the API to the item; the match goes through it |
| 6b | Formats: `fields` in version 12, its schema, its guide (the MCP brief too), the store's preview, QTI in and out |
| 6c | Editor: `fields` in the form, the match's input and labels in its own entry |
| 6d | The proof type, and the guard |

**Proof**

- **A type no file knows, end to end**: a cursor with two bounds of its own, declared in the tests alone. Written in the
  editor's form, sent, stored, exported and imported, played on the phone and the projection, graded, revealed. Today's
  test covers the server only, with shared fields. The closed list of types is widened for the test alone.
- **A guard**: the name of an own field is found only in its interaction's entries.
- **Found on the way**: the live messages carried an interaction's choices and nothing else, so a cursor's bounds would
  never have reached a phone. An interaction's view now holds its QTI element's other attributes (`settings`), read from
  the safe XML; today's types have none, and their messages are the same.
- The nine types write the same rows, items and errors as before on generated questions (the match's mixed order fixed for
  the comparison).
- The match's screens and editor are the same, looked at again in both modes, on a phone too.

## 8 septies. Lot 7: each interaction in its own module (done)

An interaction was declared in seven places: two registries in the contracts, two tables on the server (the second,
the QTI import, took no newcomer), three registries on the screens. Each place was one file that held the four
interactions together, with their parts mixed: `preset-item.ts`, `item-import.ts`, `live-interactions.tsx`,
`interaction-model.ts`. This lot gives each interaction its own folder. Nothing changes for an author or a participant.

**The unit is the interaction, with its types**: `choice` (single, multiple, true or false, poll, pictures), `order`
(ordering), `textEntry` (text, number), `match` (matching). A type is only data over its interaction, not a module.

**Four entries, one for each place the code runs**, in a folder `interactions/<name>/` of the same name each time:

| Where | One entry says | Replaces |
|---|---|---|
| Contracts | its fields, what is refused and missing, its types | `interactions.ts`, `step-types.ts` |
| Server | its item written, read back and settled; its QTI import; its lines in the format's guide | the presets, the import's readers, two tables of `bundle-guide.ts` |
| Screens | the phone's control, the answers, the reveal; how a saved question reads in a list or a preview; its types' icon and hue | `live-interactions.tsx`, half of `interaction-model.ts`, `question-type-icon.tsx` |
| Editor | its fields in the form, what is sent of them, what a new question starts with | `interaction-model.ts`, `interaction-editors.tsx`, `fixedOptionsOf` |

- **Screens and editor are apart**: the phone loads the first at once and must never load the second. It did: the
  dashboard, loaded with it, showed a line that came with the editor's fields. How a question *reads* therefore goes with
  the screens, and only its form with the editor.
- **The same way in for all**: each entry is one object, listed in one file per place and registered by the function a
  plugin's would go through. No registration by the mere import of a file: its order would decide.
- **The QTI import becomes open** too, like the rest: an interaction may bring its reader, or none.
- **What several interactions use stays shared**, outside the folders: the XML tools, the option's tiles and rows, the
  sortable list.

**What stays in shared files, on purpose**

- **The texts.** Weblate translates files, in every language: one more file per interaction would mean as many
  components to set up, and translations to move. They stay under the type's name (`questionType.matching`); a test
  checks that every type has all of its own. A plugin will add its texts under the same names when it is loaded.
- **The list of types, its enum, the format's version numbers.** They open with the loading of plugins. The copy of the
  list in `question.dto.ts` goes: it reads the contracts'.

**Icon and colour** come to the interaction. The nine colours are one formula where the hue alone changes, in light and
in dark: a type says its hue, the formula stays in `index.css`. The colours are the same to the digit. The icon's name
leaves the contracts, where nothing but the screens reads it.

**Steps**, on one branch, files moved before they are changed so that their history follows:

| Step | Contents |
|---|---|
| 7a | Contracts and server |
| 7b | Live screens, icon and colour |
| 7c | Editor |
| 7d | The guards, the docs |

**Proof**

- The same rows, items, errors, imports and exports as before on generated questions and on the public QTI samples; the
  same JSON Schema and guide, to the byte.
- The invented cursor needs its four entries and nothing else, its QTI import included.
- **Guards**: an interaction's name is found in its folders alone; a live module never imports an editor's; every type
  has its texts, its icon and its hue.
- **The first file the phone loads went from 633 to 458 KB**, compressed: the editor is out of it.
- **Found on the way**: the QTI import stripped an element of the attributes it did not know before grading it, a
  cursor's bounds among them. An interaction now names those it needs.
- The four interactions seen on real screens, light and dark, on a phone too: no difference.

**After it**, what an extension still lacks is the closed list, its texts at loading, and the decision on where its server
part runs (STEP-MODEL §11).

## 9. Lots

| Lot | Contents |
|---|---|
| 0 | **Done** (2026-12-22): the inventory (§10); the backend's guard test against a type's name |
| P | **Passed** (2026-12-22; the prototype is in the history, commit 246f388b, its items kept as the runtime's tests): the four interactions validate, grade in Node, refuse an invalid answer (the library's `validateQtiResponseVariables`; QuizDock adds only a choice given twice), render in React and leak nothing. **Prototype, which decides the library.** Four interactions: multiple choice, order, match, hotspot. For each: import an item's XML, validate it, grade in Node without a DOM, render in React, an invalid attempt refused, and a check that nothing of the key reaches the client. On a branch, thrown away or kept by its verdict. Candidate: QFlowLearn `@longsightgroup/qti3-core` (MIT, TypeScript, no runtime dependency, Node scoring, 0.14.0 on 2026-12-21; one company, no 1EdTech certification claimed) |
| 1 | **Done** (2026-12-22): the adapter's border in the contracts (`qti.ts`), its implementation (`apps/backend/src/qti/`), today's eight types written as items and graded through it, the existing scoring tests passing unchanged. The adapter's interface in the contracts (parse, validate, safe view, score), its implementation, the conformance matrix started; the engine grades today's questions through items generated from their rows (no data change) |
| 2 | **Done** (2026-12-23, §8 bis). Storage: the item as the source of truth, the migration and its `down.sql`; the credit in `answer_log`; bundle and snapshot versions |
| 3 | **Done** (2026-12-23, §8 ter). Live contract: the safe view at the start, answers by response declaration, the reveal and the distribution by response; screens keyed by interaction |
| 4 | **Done** (2026-12-24, §8 quater). Editor: fields by interaction; QTI package import and export |
| 5 | **Done** (§8 quinquies). A first new interaction end to end: the match |
| 6 | **Done** (§8 sexies). An interaction's own fields, declared once |
| 7 | **Done** (§8 septies). Each interaction in its own module |
| Later | Interactions brought by plugins as PCIs (SPECIFICATIONS-PLUGINS) |

**Libraries reviewed** (2026-12-22): Citolab `qti-components` (certified player, GPL-3.0: excluded, QuizDock is MIT);
amp-up.io `qti3-item-player` (MIT, a Vue component scoring in the browser; QTI 3 Basic and Advanced certifications
of 2023, 2024 and 2025, all marked out of date on 1EdTech's page); QFlowLearn `qti3` (the candidate); smaller ones
(agencyenterprise `qti-3-player`, examplary `qti` for packages only).

## 10. Inventory (lot 0, 2026-12-22)

What reads a mode, an option's key, a type's own field (`multiSelect`, `numericValue`, `numericTolerance`,
`acceptedAnswers`, `scoring`) or the reveal's `correctOptionIds` / `correctValue`, tests excluded. The later lots go
through these files.

- **Contracts**: `question-content.ts` (the schema, the completeness rules, `SCORING_BY_TYPE`, `FIFTY_TYPES`,
  `OPTION_TYPES`), `steps/step-types.ts` (the descriptors, `capabilitiesOf`), `steps/rules.ts`, `index.ts` (the
  `QuestionType` enum, `AnswerValue`, `PublicOption`, the start and reveal payloads), `image-choice.ts`.
- **Engine**: `game/scoring.ts` (the three graders, `closest`), `game/reveal.ts` (key and distribution),
  `game/snapshot.ts`, `game/game.types.ts` (`SnapshotQuestion`), `game/game.engine.ts` (deferred settling),
  `game/steps.ts`, `game/results.ts`, `game/player-stats.ts`, `game/session-archive.service.ts`,
  `game/game.gateway.ts`.
- **Writing and reading steps**: `questions/question-data.ts`, `questions/dto/question.dto.ts`,
  `questions/questions.service.ts`, `steps/step-rows.ts`, `steps/step-writes.ts`, `quizzes/quizzes.service.ts` (an
  answer said in words), `quizzes/dto/quiz-session.dto.ts`.
- **Formats**: `quizzes/portable/quiz-bundle.ts`, `quiz-bundle.schema.ts`, `step-bundle.ts`, `step-bundle.schema.ts`,
  `bundle-guide.ts` (the guide the MCP connector serves), `kahoot-spreadsheet.ts` (the import); `store/store-preview.ts`.
- **Editor**: `routes/question-form-model.ts`, `answer-mode-model.ts`, `question-form.tsx`, `answer-mode-editors.tsx`,
  `question-answer-sections.tsx`, `image-choice-options.tsx`, `fifty-fields.tsx`, `step-properties.tsx`,
  `step-type-modal.tsx`, `quiz-starter.ts`, `lib/question-issues.ts`, `steps/step-caps.ts`.
- **Live screens and previews**: `game/live-interactions.tsx`, `game/live-components.tsx`, `game/participant-preview.tsx`,
  `game/theme-preview.tsx`, `game/media/media-frame.ts`, `routes/player-page.tsx`, `screen-page.tsx`,
  `control-page.tsx`, `quiz-stage-preview.tsx`, `question-live-preview.tsx`, `step-view.ts`.
- **Reports**: `routes/sessions-page.tsx`, `admin/admin-stats-page.tsx`.
- **Type names tested**: none left. The frontend's guard (`steps/step-caps.test.ts`) had one; the backend now has its
  twin (`steps/type-names.spec.ts`), the bundle's two format files excepted (the public names are the format's). The
  last six tests (`question-data.ts`, `store-preview.ts`, `quizzes.service.ts`) read the capabilities.

## 11. To come

- **An inactive question** (FC, 2026-12-23; for a later release): set aside without being deleted, greyed at its place
  in the editor's list, without a number, absent from the quiz's timeline and never played. Useful on its own; an
  import could then bring an unfinished question inactive, with its reason. To settle first: the numbering and the
  question count, what makes a quiz ready, playing alone, the bundle, and a rollback, since an older release would play
  it.
- **A response in several parts** (QTI allows several response declarations per item: a choice with a free "other"
  field). STEP-MODEL §3 accepted the risk of leaving it out; for a later specification, when a type needs it.
- **Third-party grading code on the server** (`qti-custom-operator` implemented by an extension), sandboxed and
  turned on by the administrator. Not now.
- **LTI** (1EdTech's other standard: an LMS launches QuizDock, scores back to its gradebook): a need for later, not
  part of this model.
- **xAPI** (ADL, Apache 2.0): a session's answers exported as statements to a learning record store. No open standard
  covers a live session with many participants (2026-12-22): the room, the timing, the points and the shared reveal
  stay QuizDock's domain; xAPI only reports on them afterwards. Preferred to 1EdTech's Caliper, whose profiles only
  members may write.
