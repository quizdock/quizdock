import { ACCEPTED_ANSWERS_MAX, normalizeAnswer } from '@quiz-dock/contracts';
import {
  correctOf,
  creditsOf,
  distance,
  empty,
  type ForeignItem,
  Left,
  type QtiChange,
  type Read,
  SAME,
} from '../../qti/item-reader';
import { descendants, plainText } from '../../qti/xml-tree';

export function readTextEntry(item: ForeignItem): Read {
  const { 'base-type': base, cardinality } = item.declared.attributes;
  if (cardinality !== 'single') throw new Left('interaction', 'textEntry');
  if (base === 'float' || base === 'integer') return readNumber(item);
  if (base === 'string') return readText(item);
  throw new Left('interaction', 'textEntry');
}

function readText(item: ForeignItem): Read {
  // The texts it may accept: its key, its mapping's, those its rules name.
  const named = descendants(item.root).flatMap((e) =>
    e.name === 'qti-map-entry'
      ? [e.attributes['map-key'] ?? '']
      : e.name === 'qti-base-value' && e.attributes['base-type'] === 'string'
        ? [plainText(e)]
        : [],
  );
  const texts = [...new Set([...correctOf(item), ...named])].filter((t) => normalizeAnswer(t));
  if (texts.length === 0) throw new Left('no_answer');
  const credits = creditsOf(item, texts);
  const earns = (i: number) =>
    credits ? (credits[i] ?? 0) : correctOf(item).includes(texts[i]) ? 1 : 0;
  // One entry for what QuizDock compares alike: it ignores the case and the accents.
  const accepted = texts.filter(
    (t, i) =>
      earns(i) > 0 &&
      texts.findIndex((u, j) => earns(j) > 0 && normalizeAnswer(u) === normalizeAnswer(t)) === i,
  );
  if (accepted.length === 0) throw new Left('no_answer');
  if (accepted.length > ACCEPTED_ANSWERS_MAX) throw new Left('choices');
  const changes: QtiChange[] = credits
    ? texts.flatMap((answer, i) =>
        earns(i) > 0 && earns(i) < 1 - SAME
          ? [{ code: 'answer_worth' as const, answer, percent: Math.round(earns(i) * 100) }]
          : [],
      )
    : [{ code: 'grading' }];
  return { question: { ...empty('text_input'), acceptedAnswers: accepted }, changes };
}

function readNumber(item: ForeignItem): Read {
  const target = Number(correctOf(item)[0] ?? Number.NaN);
  if (!Number.isFinite(target)) throw new Left('no_answer');
  const equal = descendants(item.root).find((e) => e.name === 'qti-equal')?.attributes;
  // One figure for both sides, or one each: QuizDock takes the same on both, the wider.
  const sides = (equal?.tolerance ?? '')
    .split(/\s+/)
    .map(Number)
    .filter((n) => Number.isFinite(n) && n >= 0);
  const wide = Math.max(0, ...sides);
  const tolerance =
    equal?.['tolerance-mode'] === 'relative' ? (Math.abs(target) * wide) / 100 : wide;
  const question = {
    ...empty('numeric'),
    numericValue: target,
    numericTolerance: Number(tolerance.toPrecision(12)),
  };
  const whole = item.declared.attributes['base-type'] === 'integer';
  const step = tolerance || Math.max(1, Math.abs(target) / 10);
  const answers = [0, 0.5, 0.99, 1.01, 2]
    .flatMap((n) => [target - n * step, target + n * step])
    .map((n) => (whole ? Math.round(n) : Number(n.toPrecision(12))));
  const credits = creditsOf(item, answers);
  if (!credits) return { question, changes: [{ code: 'grading' }] };
  const same = distance(item, question, answers, credits) < SAME;
  if (same) return { question, changes: [] };
  // A margin of another shape (one side wider, a share of the answer), or another rule altogether.
  return { question, changes: [{ code: wide > 0 ? 'tolerance' : 'grading' }] };
}
