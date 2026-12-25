import {
  both,
  choicesOf,
  correctOf,
  creditsOf,
  empty,
  type ForeignItem,
  type ImportedItem,
  Left,
  nearest,
  type Read,
} from '../../qti/item-reader';

export function readOrder(item: ForeignItem): Read {
  const choices = choicesOf(item);
  if (choices.some((c) => c.picture)) throw new Left('choice_pictures');
  const key = correctOf(item);
  if (key.length === 0) throw new Left('no_answer');
  // Placing only some of them is another question.
  if (key.length !== choices.length) throw new Left('partial_order');
  const swapped = (i: number, j: number) =>
    key.map((id, at) => (at === i ? key[j] : at === j ? key[i] : id));
  const answers = [
    key,
    [...key].reverse(),
    [...key.slice(1), key[0]],
    ...key.slice(1).map((_, i) => swapped(i, i + 1)),
  ].map((ids) => both(ids, true));
  const credits = creditsOf(
    item,
    answers.map((a) => a.theirs),
  );
  // Shown in the right order, it would answer itself.
  const shown = choices.every((c, i) => c.id === key[i])
    ? [...choices.slice(1), choices[0]]
    : choices;
  const question: ImportedItem['question'] = {
    ...empty('ordering'),
    options: shown.map((c) => ({ ...c, isCorrect: false, correctOrderIndex: key.indexOf(c.id) })),
  };
  if (!credits) return { question, changes: [{ code: 'grading' }] };
  const found = nearest(item, [question, { ...question, scoring: 'partial' }], answers, credits);
  return { question: found.question, changes: found.same ? [] : [{ code: 'order_share' }] };
}
