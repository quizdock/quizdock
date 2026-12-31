# QTI 3: how answers are graded

Every question is graded by a **QTI 3** engine (1EdTech Question & Test Interoperability), behind an adapter of
QuizDock's own. The design and the lots to come are in
[SPECIFICATIONS-ANSWER-MODEL.md](../specifications/SPECIFICATIONS-ANSWER-MODEL.md); this page says what the code
does today.

A question's item is **stored** ([below](#stored-items)): the editor, the exports, the copies and the games read its
words, its choices and its key there, and a game grades on it. The bundle holds no QTI, and no message carries an item.

## The border

| Where | What |
|---|---|
| `packages/contracts/src/qti.ts` | the adapter's types: `QtiRuntime` (`validate`, `read`, `candidateView`, `correctResponses`, `score`), `CandidateItem`, `QtiScore`, `QtiIssue`, `QtiResponseValue` |
| `apps/backend/src/qti/qti-runtime.ts` | `qtiRuntime`: the engine QuizDock grades with |
| `apps/backend/src/qti/qflowlearn-runtime.ts` | its implementation, **the only file that imports the library** |
| `apps/backend/src/qti/preset-item.ts` | the presets: a question type written as its item (`writePreset`) and read back (`readPreset`), each interaction's own part in `apps/backend/src/interactions/` |
| `apps/backend/src/qti/question-item.ts` | what a preset is written from: a game's frozen question (`questionItem`) or a question's rows (`itemQuestionOf`); an answer as the item's response (`responseOf`) |
| `apps/backend/src/qti/quizdock-operators.ts` | QuizDock's custom operators and its text rules (normalising, typos) |
| `apps/backend/src/steps/step-item.ts` | a stored question read from its item (`withItem`), its item written from its rows (`itemOfRows`) |
| `apps/backend/src/game/scoring.ts` | `creditFor`: the question's item, graded by `qtiRuntime.score` |

`qti-border.spec.ts` fails if any other file of the backend, the contracts or the frontend imports the library.

## The library

[`@longsightgroup/qti3-core`](https://github.com/QFlowLearn/qti3) (QFlowLearn, MIT), pinned to **0.14.0**: parsing,
validation, the candidate-safe XML, response checks and response processing, in Node, without a DOM or a network
(the standard templates are built in).

- **It ships ES modules with an `import` condition only.** A pnpm patch
  (`patches/@longsightgroup__qti3-core@0.14.0.patch`, declared in `pnpm-workspace.yaml`) adds a `default` condition,
  so the CommonJS backend loads it through Node's `require(esm)`, and a top-level `types`, for TypeScript's `node`
  resolution. Jest turns it into CommonJS, as it does `jose` (`apps/backend/jest.config.js`). The Dockerfiles copy
  `patches/` before installing.
- **Upgrading it**: change the pinned version, redo the patch (`pnpm patch`, `pnpm patch-commit`), and run
  `src/qti` and `src/game/scoring.spec.ts`. The patch goes once the package exports a `require` or `default`
  condition.

## Items from questions

`questionItem` writes one item per question, by its interaction and capabilities (never its type's name):

| Today's type | Interaction | Response | Response processing |
|---|---|---|---|
| single choice, true or false, image choice (one) | `qti-choice-interaction`, `max-choices="1"` | single identifier | `match_correct` |
| multiple choice, image choice (several) | `qti-choice-interaction`, `max-choices="0"` | multiple identifier | `match_correct`; `partial`: `map_response`, +1 per right option, −1 per wrong one, lower bound 0 |
| ordering | `qti-order-interaction` | ordered identifier | `match_correct`; `partial`: +1 per position where `qti-index` of the response matches the correct one's |
| matching | `qti-match-interaction`, each choice `match-max="1"` | multiple directedPair | `match_correct`; `partial`: `map_response`, +1 per right pair, a wrong one worth nothing |
| text input | `qti-text-entry-interaction` | single string | `qti-member` of `quizdock.normalize(RESPONSE)` among `quizdock.normalize` of the accepted answers; `lenient`: else `quizdock.nearMember` |
| numeric | `qti-text-entry-interaction` | single float | `qti-equal` with the correct response, `absolute` tolerance (or `exact`) |
| poll | `qti-choice-interaction` | single identifier | none: no correct response |

- An option's QTI identifier is `C_` + its id: a QTI identifier may not start with a digit, a ULID may.
- A match's second side has no column: its texts are in the item alone, each named by its place in its list (`M_1`,
  `M_2`…), which says nothing of its pair. The places are mixed when the question is written, never each in front of
  its own, except between two pairs, where always crossed would tell the answer.
- Texts (the prompt, the options) are written as escaped text, a picture option as an `img`.
- A draft without a key (no right option, no target, no accepted answer) gets no correct response: it grades
  nothing. How it would grade (partial, lenient, a tolerance) is still written. An accepted answer that normalises
  to nothing (a lone accent) is never the key.
- The item's title is the prompt, or the question's id when the prompt holds nothing to read (QTI refuses a blank
  title). Characters XML cannot hold (control characters, lone surrogates) are dropped from every text.
- `closest` (numeric) ranks the room at the reveal, outside QTI (`rankClosest`); its item only says whether an
  answer is exact.

### Read back

`readPreset(xml, type)` gives the question an item was written from, as its author typed it. It reads the item's
elements (`qtiRuntime.read`, key included, server only), not the library's shortened texts. It then writes the
question again and gives null unless the result is the same XML: an item from another tool, or one edited, is never
taken for a preset and cut down to it. An incomplete draft is read back too, though the engine finds it invalid.

`preset-item.spec.ts` checks it on every type, setting and scoring with awkward texts, and on every question of the
shipped samples.

## Stored items

`step.item` holds a question's item, its key included: it never leaves the server. A slide has none.

- **Every write of a question writes both**, from one content and in one statement: its item, and the columns that
  say the same (`answer_option`, `accepted_answer`, `step.prompt`, the numeric fields of `step.config`). Creating,
  importing and editing go through `questionAnswers` (`questions/question-data.ts`), a copy through `copiedStep`
  (`steps/step-writes.ts`), which names the copy's own options.
- **The item is what is read.** `withItem` (`steps/step-item.ts`) puts what it says in place of the columns, for every
  reader at once (`loadStepRows`). Colours, shapes, pictures, what a 50:50 strikes, times, points and `closest` are
  not the item's: they stay the columns'.
- **The columns are read in two cases**, for a question still without an item, and when the item's options are not
  the stored ones (an older release edited it without the rollback command; logged as a warning). An edit made that
  way to a prompt, a number or an accepted answer alone is not seen: go back with `./quizdock rollback`.
- **A game freezes the item** in its snapshot (`SnapshotQuestion.item`). It is written from the frozen fields instead
  when the snapshot has none (a game in progress across the upgrade) or when the engine refuses the stored one (a
  quiz made ready before a rule it breaks).
- **A missing item is written at the start** (`StepItemsService`), in batches, while the server already answers: the
  questions from before the column, or those a rollback emptied. A question saved meanwhile keeps its own item;
  `updated_at` does not move. What a stop interrupts, the next start resumes.
- **A rollback empties the items** (`down.sql`): the older release edits the columns alone, and a stale item would
  undo its edits on the next upgrade.
- **A picture** is written `media/<asset id>`, never by its URL.

`answer_log.credit` keeps the share of the credit an answer earned, 0 to 1. It is null for a poll, and for a wrong
answer logged before the column, which may have earned a part.

## In a live game

A game reads how each question is answered from its item, once, when it opens (`game/live-question.ts`), and freezes
it in its snapshot: `interaction` (the candidate view, with each choice's tile and picture address, and whether
there is a right answer) and `correct` (the right values; every accepted text for a text). A snapshot from before
these fields has them read from its question (`liveOf`).

| Message | Holds |
|---|---|
| `question:start` | `interaction`, never `correct` |
| `question:reveal` | `correct`, and `tally`: how many people answered, how many were entirely right, and the count of each choice or pair |
| `game:outline` (the host's console alone) | `correct` |

- **Options go by the item's names** (`C_…`) from the opening of the game on: answers, reveal, 50:50 and archive alike.
- **An answer that does not fit the question is refused** (`answer:ack`, reason `unknown`), not counted as wrong: an
  unknown choice, a text for a number, half a pair. The participant may still answer.
- **The engine names no interaction**: the tests play a match from its item alone, over sockets, to the reveal.
- **The snapshot keeps the options and the key as rows too**, for a release from before the items to read after a
  rollback; no message carries them.

## Grading

`qtiRuntime.score(item, { RESPONSE })`:

1. **Checks the response** against its declaration and its interaction with the library's
   `validateQtiResponseVariables` (cardinality, base type, a known choice, minimum and maximum, a complete order, a
   pair's direction, `match-max`), then adds two refusals of QuizDock's own: a choice given twice (QTI lets a
   `multiple` container repeat a value) and a number given as a text (QTI would read `"0.8"` as a float, and the
   processing then fails on it). A refused response earns nothing (`accepted: false`).
2. **Runs the response processing**, QuizDock's custom operators registered by their class.
3. **Gives the credit**: the item's `SCORE` over the `SCORE` its correct response earns, clamped to 0..1. One rule
   for every processing; the points, the speed, the hint and the streak then apply to it as before
   ([scoring.md](scoring.md)).

Parsed items are kept by their XML (256 at most, the oldest dropped first): a question is parsed once, not once per
answer.

## Exporting a package

*Export as QTI 3*, in a quiz's menu, makes a content package for another tool: `imsmanifest.xml`, a test with the
questions in the quiz's order, one item each, their media. The ordinary export stays the backup: it keeps all of the quiz.

- **An exported item is QTI alone** (`qti/item-export.ts`), not the stored one: another engine has none of QuizDock's
  operators and would give nothing to every typed answer. The accepted texts become a mapping, the case ignored, each
  one that has accents accepted without them too; the texts become HTML (`qti/markdown-html.ts`).
- **What another tool grades more strictly is said first**: typos tolerated, and *closest wins*, which becomes an answer
  within the margin. So is what stays: slides, times and points, hints, 50:50, layouts, theme.
- **An unfinished question does not go**: it would not be a valid item.
- **The explanation** is a modal feedback shown whatever the answer.

The sixteen shipped samples export to files the official QTI 3 schemas accept (items, tests, manifests) and come back
as the same questions, those with a sound or a video aside, which the import does not take.

## Importing a package

*New quiz* → *Import a file…*, the operator's CLI and the administration take a QTI package (a zip with its
`imsmanifest.xml`, at its root or one folder down) or a lone item (`.xml`), in QTI 3, 2.2 or 2.1. `quizzes/portable/qti-package.ts` opens it:
the items in the order of its test, then the others in the manifest's. `qti/item-import.ts` reads each one, by its interaction, into an
ordinary question; it is then edited, exported and played like any other, and nothing of the original item is kept.

- **QTI 2.1 and 2.2 are brought to QTI 3 first** (`qti/qti2.ts`): the elements and attributes are renamed, the
  standard templates pointed at QTI 3's, the texts left as they are; the rest of the import knows QTI 3 alone. QTI
  1.2 is another model: the file is refused and the message says which versions to export.
- **How an item grades is found by grading it**, not by reading its rules, which take many forms: the engine scores
  the same answers on the item and on the question it would become. Equal, nothing is said; otherwise the nearest of
  QuizDock's gradings is taken and the report says what changed. A grading the engine cannot read (another tool's own
  template) leaves the key the item gives, said too.
- **The engine is given only what grades an item**: its declarations, its choices' names, its rules. A feedback, a
  style or an attribute it would refuse is no reason to lose a question.
- **What cannot be asked as it is is left out**, named in the report with its reason (`QTI_LEFT_REASONS`): an
  interaction QuizDock does not have, several in one item, a formula, a table, values drawn at random, a sound or a
  video, a picture missing from the package.
- **Its content becomes Markdown**: paragraphs, bold, italics, lists, code; digits above or below the line become the
  Unicode ones. One feedback for the whole item is the explanation; feedback by answer is dropped.
- **Choices to shuffle are shuffled once**, the same way at each import: QuizDock shows choices in their order, and the
  right one often comes first in such files. An order given in the right one is turned.
- **A match is taken when it goes one to one**, 6 pairs at most: several to one, or one left without its own, is
  another question, left out and said.
- **A typed text** is compared QuizDock's way, the case and the accents ignored, whatever the item says.
- **The file is not trusted**: the archive limits of any import, no DTD, no address outside the package, each picture
  checked by its content. With no item to import, the file is refused with the list of reasons.

Tried on 1EdTech's public QTI 3 packages, on its 2.2 examples (56 of 57 give the question their official QTI 3
version gives, the last one differs between the two) and on a 2.1 test written by the ONYX editor. None is shipped:
their licence does not allow it.

## Custom operators

QTI does not say how QuizDock compares texts. Two `qti-custom-operator`s, under QuizDock's classes, say it:

| Class | Takes | Gives |
|---|---|---|
| `quizdock.normalize` | a text, or a list of texts | each without accents nor case, spaces collapsed and trimmed (`normalizeAnswer`, applied twice: "İ" needs it); in a list, one left with nothing is dropped |
| `quizdock.nearMember` | a normalised text, a list of texts | whether it is one of them within a typo: no edit for a text of 3 characters or fewer, 1 up to 5, 2 beyond |

Another engine leaves an operator it does not know to NULL: such an item graded elsewhere earns nothing.

## The conformance matrix

What QuizDock does with each QTI part. A **yes** is proved by a test (`apps/backend/src/qti/*.spec.ts`); a lot of
the [specification](../specifications/SPECIFICATIONS-ANSWER-MODEL.md) fills the rest.

| Interaction | Import | Validate | Render (live) | Grade on the server | Export without loss |
|---|---|---|---|---|---|
| `qti-choice-interaction` (single, multiple, pictures) | yes¹ | yes | yes | yes | yes |
| `qti-order-interaction` | yes¹ | yes | yes | yes | yes |
| `qti-text-entry-interaction` (string, float) | yes¹ | yes | yes | yes | yes² |
| `qti-match-interaction` (one to one) | yes¹ | yes | yes | yes | yes |
| `qti-hotspot-interaction` | no | yes | no | yes | no |

¹ As a question of QuizDock's; what it cannot ask is left out with its reason (*Importing a package*).
² Typos tolerated and *closest wins* aside (*Exporting a package*).

| Response processing | Grade on the server |
|---|---|
| `match_correct` | yes |
| `map_response` | yes |
| `map_response_point` | not tested |
| conditions with `qti-match`, `qti-index`, `qti-member`, `qti-equal` (tolerance), `qti-sum` | yes |
| `quizdock.normalize`, `quizdock.nearMember` | yes |
| an unknown custom operator | NULL, as QTI says |

**The candidate view** (`candidateView`) is built from the library's candidate-safe XML alone (no correct response,
mapping nor processing): the tests check, for the four interactions and today's fourteen presets, that nothing of
the key reaches it and that the options keep the author's order. It gives each interaction its prompt, its choices
(a picture choice with its picture, a match's two sides, a hotspot's areas on the interaction's picture) and the
number of choices the engine allows, QTI's defaults applied, and its element's other attributes (`settings`: a slider's
bounds, which QTI takes from 0 up in this library); the question of a text entry, which has no prompt of
its own, is in the item's `text`.

**An interaction is declared once in each place that knows it**, by its QTI name:

| Where | Its folder or file | Says |
|---|---|---|
| Contracts | `packages/contracts/src/interactions/<name>.ts` | the fields of a question it reads, those it alone has, what a draft may not hold, what is missing to play it; its types of question |
| Server | `apps/backend/src/interactions/<name>/` | how it is written as an item and read back, what it settles by itself (the order of a match's second side), how another tool's item is imported, its lines of the format's guide |
| Screens | `apps/frontend/src/interactions/<name>/screens.tsx` | the phone's control, the answers, the reveal; how a saved question reads in a list or a preview; its types' icon and hue |
| Editor | `apps/frontend/src/interactions/<name>/editor.tsx` | its fields in the question's form, what is sent of them, what a new question starts with |

The four lists that hold them (`index.ts` on the first two sides, `screens.tsx`, `editor.ts`) go through the functions
that register one more. The phone loads the screens at once and never the editor: a test follows its imports.

The rest asks which fields a question has (`capabilitiesOf(type).fields`), never the interaction's name: guard tests
refuse it out of its folders, on both sides. Its texts are the application's, under the type's name
(`questionType.matching`), so that Weblate has them with the others; a test checks that no type misses one.

**A field an interaction alone has** (a match's other side) is declared with it, in its `own`: its name, whether an
option or the question holds it, a kind (`text`, Markdown, or `number`), its limits. Its value goes by name in
`fields`, on the option or on the question, the same in the form, the API, the server and the bundle; the item is its
only home. No file on the way knows its name, which the guard tests check too. The fields several interactions may use
(`isCorrect`, `correctOrderIndex`, `acceptedAnswers`, the number) keep their own places.

A type declared by the tests alone, a cursor with its two bounds (`new-interaction` specs, on both sides), goes this way
from the editor's form to the stored item, the bundle, the import, the phone and the reveal, by its four entries. Its
texts would still be QuizDock's, and the list of types is closed: the tests widen it for themselves.

**On the screens**, a question is drawn from its `interaction`, never from its type. `interactions/screens.tsx`
(frontend) holds one entry per QTI kind (`choice`, `order`, `match`, `textEntry`): the phone's control, the answers while the
question runs, the reveal on each screen. A kind without an entry (a hotspot) says on every screen that it
is not supported, and the game goes on. *N found it* and each choice's
share count people, from the reveal's `tally`: with several right answers, the shares may add up to more than 100 %. The editor's previews
build the same payload from the question being written (`read.live` of its screens).
