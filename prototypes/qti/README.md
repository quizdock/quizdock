# QTI 3 prototype (lot P)

Lot P of [SPECIFICATIONS-ANSWER-MODEL.md](../../specifications/SPECIFICATIONS-ANSWER-MODEL.md): does
QFlowLearn's `@longsightgroup/qti3-core` (0.14.0, MIT) fit QuizDock behind its own adapter?

Outside the pnpm workspace. Run it with `./run.sh` (two `node:24` containers; the check runs without a network).

- `items/`: four QTI 3 items, one per interaction (multiple choice, order, match, hotspot).
- `src/qti-runtime.ts`: the adapter's interface, QuizDock types only.
- `src/qflowlearn-runtime.ts`: its implementation over the library.
- `src/render.tsx`: QuizDock-style React components fed by the candidate-safe view.
- `src/run.ts`: the checks, printed as a table.

## Result (2026-12-22)

| interaction | validate | grade (Node) | refuse invalid | render (React) | no key leak |
|---|---|---|---|---|---|
| choice | yes | yes | yes | yes | yes |
| order | yes | yes | yes | yes | yes |
| match | yes | yes | yes | yes | yes |
| hotspot | yes | yes | yes | yes | yes |

- **Validate**: a key outside the choices, a malformed XML and an undeclared response are refused on import.
- **Grade**: `match_correct` and `map_response` give the expected credits (½ for one of two planets, ⅓ for one of
  three capitals), in Node, without a DOM and without a network (the standard templates are built in).
- **Refuse invalid**: **not done by the library.** `session.respond()` records any value; checking an answer against
  its interaction is a player's job, in the browser. The adapter does it on the server (`responseIssues`):
  cardinality, base type, known choices, duplicates, min/max choices, a full order, a match's direction and
  `match-max`. About 70 lines, generic over QTI attributes; the conformance matrix must cover it for every
  interaction QuizDock adds.
- **No leak**: the view is built from the library's candidate-safe XML (`buildQtiDeliverySafeXml`), which drops the
  correct responses, mappings and processing; the safe XML grades nothing.
- **Speed**: 200 answers graded in about 40 ms, the item parsed each time (no cache).
- **The credit** is the item's `SCORE` over the `SCORE` its correct response earns: one rule for every template.

## Verdict

The library fits, as the adapter's engine: parsing, validation, the candidate-safe XML and the scoring work as
QuizDock needs, with no library type crossing the adapter. QuizDock writes the answer checks itself. The risk stays
the one known before: a 0.x library from one company, no 1EdTech certification.
