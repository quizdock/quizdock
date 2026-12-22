# QuizDock — The answer model (responses, interactions, grading)

> What a question **asks for** said generically, so that a new kind of question is a combination of parts QuizDock
> already knows rather than one more answer mode written through the engine, the editor and the screens. It refines
> the step types of [SPECIFICATIONS-STEP-MODEL.md](./SPECIFICATIONS-STEP-MODEL.md) §3 and settles its open question
> §11 (where third-party code may run). It borrows its concepts from **IMS QTI** (response declaration, interaction,
> response processing), the established model of assessment engines; it does not import QTI's format.

Status: **draft** (2026-12-22). Nothing built.

---

## 1. Why

The step model removed the type names from the code; it kept the opinion of a choice quiz. A step type is still a
set of switches over three answer modes, and each mode is hand-written end to end:

- **The capabilities have a fixed shape**: `answerMode`, `inputType`, `options`, `severalRight`, `mediaOptions`,
  `fixedOptions` (`contracts/steps/step-types.ts`). A new type can only set these switches. A point on a picture,
  pairs to match, a value on a slider or items to sort into groups fit none of them.
- **A mode mixes what is shown with what is graded**: `pick`, `order` and `input` each fix the participant's control,
  the answer's shape and its grader (`game/scoring.ts`: `gradePick`, `gradeOrder`, `gradeInput`). `input` then
  branches again on `inputType`.
- **The right answer lives in the options**: `answer_option.is_correct` and `correct_order_index`, beside
  `numericValue`, `numericTolerance` (in `step.config`) and the `accepted_answer` table. Each mode keeps its key its
  own way; a new mode adds one more.
- **The scorings are a global list** (`standard`, `partial`, `closest`, `lenient`), each written inside one grader
  and allowed per type (`SCORING_BY_TYPE`), rather than rules that combine.
- **The live contract assumes options**: `QuestionStartPayload.options`, `multiSelect`; `QuestionRevealPayload`
  carries `correctOptionIds` or a `correctValue`, and a `distribution` keyed by option id or reduced to
  `correct` / `incorrect` (`game/reveal.ts`).
- **The colour and the shape belong to an option** (`answer_option.color`, `shape`): a presentation of the tiles
  stored as a property of the answer.
- **About thirty places** in the backend and the frontend still name a type outright, outside the tests and the
  translations.

What is already generic stays: `step.type` is a string and `step.config` a JSON column (STEP-MODEL §7), the
registries are open and namespaced, the graders and the live components are registered by mode
(`registerGrader`, `registerAnswerModeLive`), the elements and the layouts read capabilities.

## 2. Principles

- **Three parts, each said once.** What the answer is (its **response**), how a participant gives it (its
  **interaction**), how it is graded (its **processing**). A step type is a combination of the three, with its
  defaults.
- **The response is data.** Its shape is declared, never coded: the engine validates, stores, counts and reveals any
  answer from its declaration.
- **Grading is declarative.** A processing is an expression over operators QuizDock provides (§5), written as data.
  The server evaluates it and runs no one else's code.
- **Third-party code runs in the browsers only.** An extension brings interactions (the control on the phone, the
  reveal, the editor's fields), free code; it grades with expressions of its own over QuizDock's operators. This
  settles STEP-MODEL §11.
- **The answer key is a secret apart.** It is stored apart from what the participants receive, and leaves the server
  only at the reveal (as today for the numeric target and the accepted answers).
- **Points stay QuizDock's.** A processing gives a credit, 0 to 1. The base points, the speed weighting, the hint's
  penalty and the points mode apply to that credit, the same for every type (SPECIFICATIONS.md §5).
- **Today's types are presets.** The eight question types keep their public names in the bundle, the store and the
  editor; each becomes a combination of the parts below. What a preset does, an extension's type can do.

## 3. The response

A response declaration says what an answer is, whatever the screen it is given on:

- its **cardinality**: `single` (one value), `multiple` (a set), `ordered` (a sequence);
- its **base type**: `identifier` (a choice, by its id), `text`, `number`, `point` (on a picture, in its own
  coordinates), `pair` (two identifiers: a match);
- its **bounds**: at least and at most so many values (a multiple choice of 1 to 3), a text's length, a number's
  range and step.

The engine checks an answer against its declaration before anything else (today `isAnswerValue` and the graders each
check part of it). An answer outside its declaration is refused, never graded 0 in silence.

## 4. The choices

- **A choice** is a value an interaction offers: its id, its content (a text, a media with its alternative text) and
  its order. A response of base type `identifier` or `pair` points at choices.
- **Choice sets**: an interaction may hold several (pairs to match: a left set and a right set; groups to sort into:
  the items and the groups). A choice belongs to one set.
- **Presentation is not the choice's**: the colour and the shape of a tile are the `choice` interaction's way to show
  it, kept with the choice for that interaction but not part of the answer. A match draws its sets otherwise.
- **The 50:50 reads the choices and the key**: it needs a `single` `identifier` response with a key and two wrong
  choices or more (today `wrongOptions`, `RULES.fiftyType`).

## 5. The answer key and the processing

- **The answer key** is in the response's shape: one identifier, a set, a sequence, accepted texts, a number, a
  zone on a picture (a circle or a polygon in the picture's coordinates), a set of pairs.
- **A processing** turns an answer and the key into a credit. It is an **expression** over a set of **operators**
  QuizDock provides (comparisons, set membership, sums and bounds, a distance, a normalised text, a point inside a
  zone, conditions), written in JSON and checked by a schema, as QTI's response processing is. An extension composes
  its own processing from them; the server evaluates the expression and runs no third-party code.
- **The templates** are expressions written once, with parameters, so that an author or a preset names one rather
  than writing it:

  | Template | Credit | Today |
  |---|---|---|
  | `match` | 1 when the answer equals the key, else 0 (a set compares as a set) | single and multiple choice, true or false, image choice: `standard` |
  | `map` | the sum of each value's weight, clamped to 0..1; a wrong value may weigh negative | multiple choice: `partial` |
  | `sequence` | the share of values in their place | ordering: `partial` |
  | `text` | a normalised text among the accepted ones; option `lenient` (typos) | text input, `lenient` |
  | `tolerance` | a number within the key's tolerance | numeric: `standard` |
  | `zone` | a point inside one of the key's zones | (new: a point on a picture) |
  | `rank` | settled at the reveal, by distance to the key among every answer | numeric: `closest` |
  | `host` | the host marks each answer right or wrong at the reveal | (new: a drawing, a free answer) |
  | none | no credit: the answers are counted, never right or wrong | poll |

- **Deferred processing**: `rank` needs every answer and `host` needs the host, so both run at the reveal (as
  `closest` does today: `isDeferred`, `rankClosest`). A template says whether it is deferred; the engine handles
  both cases once. In an auto-paced game (solo, or a game set to auto), `host` has no one to mark: a step with it cannot be
  presented there.
- **A ranking alone**: with one answer, `rank` grades it by its distance to the key, never as the first of one. The
  scale takes the live steps with the relative error in place of the rank (decided 2026-12-22): within the tolerance
  100 %, up to 5 % off 75 %, up to 10 % 50 %, up to 25 % 30 %, beyond 10 %. A target of 0 has no relative error: only
  an answer within the tolerance earns more than 10 %. Today a lone `closest` answer is ranked
  first and earns the full points whatever its value (`rankClosest`, `CLOSEST_RANK_SHARE[0]`), which a solo game
  shows.
- **Graded** is derived: a step is graded when it has a key and a processing.

## 6. The interaction

- **An interaction** is a named frontend component family: the control a participant answers with, its reveal on
  each screen (the phone, the projection, the console), its fields in the editor, its line in the report. It declares
  the response shapes it can produce and the choice sets it needs. This is today's `AnswerModeLive` and the editor's
  answer-mode registry, keyed by interaction rather than by mode.
- **The built-in interactions**: `choice` (tiles, one or several), `order` (a list to put right), `text-entry`,
  `number-entry`. Candidates for the first new ones: `hotspot` (a point on a picture), `match` (pairs), `slider`
  (a number by dragging).
- **Its configuration** (how many tiles at most, a picture to point on, a slider's range) sits in `step.config`,
  checked by a JSON Schema the interaction publishes, so an instance without its code still validates and keeps it
  (STEP-MODEL §8).
- **An interaction the instance does not have**: the step is kept, the editor shows it unavailable, the quiz cannot
  be presented (STEP-MODEL §8). Its answers could still be graded, the processing being QuizDock's.

## 7. The live contract

- **At the start**, a step sends its interaction, its public configuration, its choices (without the key) and its
  response declaration, in place of `options` and `multiSelect`.
- **At the reveal**, it sends the key in the response's shape and a **distribution** by value: by choice for an
  identifier, by pair for a match, by bucket for a number or a point (the interaction says how), by "right / wrong"
  where no bucket makes sense. It replaces `correctOptionIds` and `correctValue`.
- **An answer** is sent as a value of the declared shape; `AnswerValue` becomes the union of the base types.

## 8. Today's types as presets

| Type | Interaction | Response | Processing |
|---|---|---|---|
| `single_choice` | `choice` | single identifier | `match` |
| `multiple_choice` | `choice` | multiple identifier | `match`, or `map` for `partial` |
| `true_false` | `choice`, two fixed choices | single identifier | `match` |
| `image_choice` | `choice`, media choices | single or multiple identifier | `match` or `map` |
| `ordering` | `order` | ordered identifier | `match`, or `sequence` for `partial` |
| `text_input` | `text-entry` | single text | `text` |
| `numeric` | `number-entry` | single number | `tolerance`, or `rank` for `closest` |
| `poll` | `choice` | single identifier | none |

`scoring`, `multiSelect` and `numericTolerance` stop being fields of the step: they become the processing's and the
response's parameters, the editor showing them as today.

## 9. Storage and formats

- **`step.config`** keeps the interaction's configuration and the response declaration.
- **The choices** keep a table (today `answer_option`), generalised: its set, its content, its media (one foreign key,
  so the media usage keeps reading one slot), the interaction's presentation. `is_correct` and
  `correct_order_index` leave it for the key.
- **The answer key** is one JSON column of its own (`step.answer_key`, JSONB), apart from the configuration, so the
  API and the bundle treat the secret apart. It is validated by the response's JSON Schema; that the values it cites
  exist (a choice's id, a pair's two ids) is checked at the step's boundary on every save, like today's "one right
  option ticked" (STEP-MODEL §2: the step is the aggregate). Decided 2026-12-22, over rows: a key takes the
  response's shape (a point, zones, pairs, a sequence), which rows would need a table per shape to hold; the grading
  reads the frozen snapshot in memory, never the database.
- **`accepted_answer` joins the key**: the `text` key holds the accepted texts with their normalised form. No query
  reads its `normalized` index today; its writes are the only use.
- **Expand, then contract** (SPECIFICATIONS-ROLLBACK): the old columns stay frozen and `@deprecated` for the window,
  the `down.sql` rebuilds them from the presets, and a step a preset cannot express says what becomes of it.
- **The bundle** gets a new version holding the three parts; an import reads every earlier version and converts it.
  The store's templates follow through their bundles.
- **The snapshot** gets a new version, with its upcaster; archived sessions are never rewritten. `answer_log.answer_value`
  is already JSON and keeps any shape.

## 9 bis. Statistics

- **Statistics read the answers, never the key.** What was right is what the key said when the step was played: an
  author who corrects a key afterwards must not rewrite the history. The verdict is frozen in the log, as today
  (`answer_log.is_correct`, `points_awarded`).
- **The log keeps the credit**: `answer_log` gains the credit the processing gave (0 to 1). A boolean loses what a
  partial grading said.
- **A read model when the queries need it**: statistics across sessions and quizzes (the wrong choice most often
  picked, a choice's success over time) read a derived table, one row per answered value (the session, the step, the
  value, its credit), filled at archiving and rebuildable from `answer_log`. It is not built before a screen needs it;
  until then JSONB queries over the log answer the occasional question.

## 10. Lots

| Lot | Contents |
|---|---|
| 0 | Inventory: every place that reads a mode, an option's key or `correctOptionIds`, from the engine to the report and the MCP guide; a guard test that no code outside a descriptor names a type |
| 1 | Contracts: the response declaration, the processing catalogue and the presets; the engine validates and grades through them. No data change: the presets read today's columns |
| 2 | Storage: the answer key as JSON, `accepted_answer` into it, the choices generalised, the credit in `answer_log`, the migration and its `down.sql`; bundle and snapshot versions |
| 3 | Live contract: start, answer and reveal payloads by response; the distribution by value; the screens' components keyed by interaction |
| 4 | Editor: fields by interaction and processing; the scorings shown as processing options |
| 5 | Proof: one new interaction built only from the parts, `hotspot` (a `point` response, a `zone` key) or `match` |
| Later | Interactions brought by extensions (SPECIFICATIONS-PLUGINS, once its display slots are in place) |

## 10 bis. Inventory (lot 0, 2026-12-22)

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
- **Live screens and previews**: `game/answer-modes.tsx`, `game/live-components.tsx`, `game/participant-preview.tsx`,
  `game/theme-preview.tsx`, `game/media/media-frame.ts`, `routes/player-page.tsx`, `screen-page.tsx`,
  `control-page.tsx`, `quiz-stage-preview.tsx`, `question-live-preview.tsx`, `step-view.ts`.
- **Reports**: `routes/sessions-page.tsx`, `admin/admin-stats-page.tsx`.
- **Type names tested**: none left. The frontend's guard (`steps/step-caps.test.ts`) had one; the backend now has its
  twin (`steps/type-names.spec.ts`), the bundle's two format files excepted (the public names are the format's). The
  last six tests (`question-data.ts`, `store-preview.ts`, `quizzes.service.ts`) read the capabilities.

## 11. To come (decided 2026-12-22)

- **A response in several parts**, as QTI allows several declarations per item: a choice with a free "other" field
  needs two (an identifier and a text); STEP-MODEL §3 had accepted the risk of leaving it out. For a later
  specification, when a type needs it.
- **Third-party grading code on the server**, sandboxed (WebAssembly) and turned on by the administrator, for a
  grading the operators cannot express. Not now; the expression model leaves room for it as one more operator.
