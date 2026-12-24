import { IMAGE_CHOICE_OPTION_COUNTS } from '@quiz-dock/contracts';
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

export function readChoice(item: ForeignItem): Read {
  const choices = choicesOf(item);
  const several = item.declared.attributes.cardinality === 'multiple';
  const pictures = choices.filter((c) => c.picture).length;
  // Pictures are answers when each choice is one, alone: QuizDock shows no other.
  if (
    pictures > 0 &&
    (pictures < choices.length ||
      choices.some((c) => c.text) ||
      !(IMAGE_CHOICE_OPTION_COUNTS as readonly number[]).includes(choices.length))
  ) {
    throw new Left('choice_pictures');
  }
  const ids = choices.map((c) => c.id);
  const key = correctOf(item).filter((id) => ids.includes(id));
  const answers = picksOf(ids, key, several);
  const credits = creditsOf(
    item,
    answers.map((a) => a.theirs),
  );
  // Without a key nor a grading, it asks an opinion.
  if (!credits && key.length === 0) {
    if (item.graded || several || pictures > 0) throw new Left('no_answer');
    return {
      question: {
        ...empty('poll'),
        options: choices.map((c) => ({ ...c, isCorrect: false, correctOrderIndex: null })),
      },
      changes: [],
    };
  }
  const best = credits ? answers[credits.indexOf(Math.max(...credits.map((c) => c ?? 0)))] : null;
  // The key the item gives, unless its own grading prefers another answer.
  const keyed = answers.findIndex((a) => sameSet([a.theirs].flat() as string[], key));
  const right = credits && best && credits[keyed] !== 1 ? ([best.theirs].flat() as string[]) : key;
  const question: ImportedItem['question'] = {
    ...empty(pictures > 0 ? 'image_choice' : several ? 'multiple_choice' : 'single_choice'),
    multiSelect: pictures > 0 && several,
    options: choices.map((c) => ({
      ...c,
      isCorrect: right.includes(c.id),
      correctOrderIndex: null,
    })),
  };
  if (!credits) return { question, changes: [{ code: 'grading' }] };
  const candidates = several
    ? [question, { ...question, scoring: 'partial' as const }]
    : [question];
  const found = nearest(item, candidates, answers, credits);
  return { question: found.question, changes: found.same ? [] : [{ code: 'weights' }] };
}

const sameSet = (a: readonly string[], b: readonly string[]) =>
  a.length === b.length && a.every((v) => b.includes(v));

/** The answers a choice is tried on: every one where they are few, those that tell gradings apart else. */
function picksOf(ids: readonly string[], key: readonly string[], several: boolean) {
  if (!several) return ids.map((id) => both([id], false));
  const sets =
    ids.length <= 5
      ? Array.from({ length: 2 ** ids.length - 1 }, (_, i) =>
          ids.filter((_, bit) => (i + 1) & (1 << bit)),
        )
      : [
          [...key],
          [...ids],
          ...ids.map((id) => [id]),
          ...ids.map((id) => (key.includes(id) ? key.filter((k) => k !== id) : [...key, id])),
        ];
  return sets.filter((set) => set.length > 0).map((set) => both(set, true));
}
