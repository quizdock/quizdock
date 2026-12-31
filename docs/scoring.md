# Scoring

How an answer earns points (`apps/backend/src/game/scoring.ts`, pure functions
covered by golden tests). Whether an answer is right, and its share of credit, is
graded by the QTI 3 engine on the question's item ([qti.md](qti.md)); the points
below apply to that credit.

## Base

- **Base points** come from the question's points mode: `standard` 1000,
  `double` 2000, `none` 0, `fixed` 1000 without speed weighting.
- **Speed**: a right answer earns `base × (1 − t/T / 2)` — everything when
  instant, half at the time limit (`fixed` mode skips this).
- **Streak**: `+100` per consecutive right answer beyond the first, capped at
  `+500`. A wrong answer resets it; an unscored question (poll, `none`) leaves
  it untouched. A participant's own result says it apart (`yourResult.streak`), beside the
  question's points and what the time left of them (`yourResult.sum`): their phone plays
  the whole calculation, one operation after the other.
- A late answer (after the deadline + 300 ms grace) is refused before it is scored: it does
  not count, and the streak stays as it was — as with no answer at all.

## Scoring rules per type (`question.scoring`)

| Type | `standard` (default) | Variant |
| --- | --- | --- |
| single choice, true/false | right option = full credit | — |
| multiple choice | all or nothing: the ticked set must match exactly | `partial`: `(right ticks − wrong ticks) / right answers`, never below 0 |
| ordering | all or nothing: every element in place | `partial`: share of elements at the right position |
| matching | all or nothing: every pair right | `partial` (a new question's default): share of right pairs |
| text input | exact match after normalisation (case, accents, spaces) | `lenient`: Levenshtein distance to an accepted answer: none allowed up to 3 characters, ≤ 1 up to 5, ≤ 2 beyond |
| numeric | within `numericTolerance` of the target | `closest`: see below |
| poll | never scored | — |

**Partial credit** gives `credit × timed points`; the streak neither grows nor
breaks. Full credit behaves like a right answer.

**Closest wins** (numeric) is settled at the reveal, once every answer is
known: answers are ranked by distance to the target (ties share a rank).
Exact (within the tolerance) = full base points; otherwise 100 / 75 / 50 /
30 % by rank, 10 % beyond the fourth. A lone numeric answer (a solo game,
a room where one participant answered) has no one to be ranked against: it
is graded by its error relative to the target instead, 75 % up to 5 % off,
50 % up to 10 %, 30 % up to 25 %, 10 % beyond; with a target of 0, 10 %
unless within the tolerance. Exact is what the question's item says, as for
a `standard` numeric; distances and relative errors are read as decimals (12
significant digits), so 0.8 is within 0.1 of 0.7 and two answers either side
of the target tie. No speed bonus — precision is the game. The reveal shows
the ranking (nickname, value, distance, points) and each participant sees
their own rank and distance.

## Hints (SPECIFICATIONS-HINTS)

A question's hint takes `penaltyPct` % of the points an answer **given after its
reveal** earns on that question (`withHint`), rounded; an answer given before keeps
them all. The share comes off the question's points only — speed-weighted, partial
credit or *closest wins* alike — never off the streak bonus, and a right answer
given after the hint still grows the streak. A wrong answer stays at 0. A hint never
revealed (hints switched off, or its time not reached) costs nothing. What the hint
took is kept with the answer (`hintLost`).

A question's 50:50 has its own `penaltyPct`, taken the same way from an answer given
after it. An answer given after both loses the two shares added up, 100 % at most;
the loss is split between them by their shares (`hintLost`, `fiftyLost`).

## Ranking (`apps/backend/src/game/results.ts`, `rankPlayers`)

A quiz's leaderboard, podium and archived `finalRank` order players by score,
then by answer time saved (`answerTimeSavedMs`, the highest first: the shortest
total answer time, an unanswered question saving nothing, questions before a
late join included), then by arrival (`joinedAt`). The room's standings
(`scoreTable`) add up the archived quizzes and break ties by arrival in the room.
