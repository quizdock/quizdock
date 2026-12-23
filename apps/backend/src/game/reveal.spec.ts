import { OptionColor, OptionShape, QuestionType } from '@quiz-dock/contracts';
import type { AnswerRecord, SnapshotOption, SnapshotQuestion } from './game.types';
import { buildRevealCommon } from './reveal';

let seq = 0;
const opt = (over: Partial<SnapshotOption> = {}): SnapshotOption => ({
  id: `o${seq++}`,
  text: 'x',
  color: OptionColor.Red,
  shape: OptionShape.Triangle,
  media: null,
  isCorrect: false,
  correctOrderIndex: null,
  ...over,
});

const question = (over: Partial<SnapshotQuestion> = {}): SnapshotQuestion => ({
  id: 'q',
  orderIndex: 0,
  type: QuestionType.SingleChoice,
  prompt: 'Q ?',
  media: { visual: null, audio: null },
  answerExplanation: null,
  background: null,
  textTone: 'light',
  textOutline: false,
  timeLimitS: 20,
  revealDelayS: null,
  basePoints: 1000,
  numericValue: null,
  numericTolerance: null,
  acceptedAnswersNormalized: [],
  options: [],
  ...over,
});

const rec = (answer: AnswerRecord['answer'], isCorrect = false): AnswerRecord => ({
  answer,
  isCorrect,
  pointsAwarded: 0,
  tMs: 0,
  receivedAt: 0,
});

describe('buildRevealCommon', () => {
  it('single_choice : bonnes options + répartition par option (0 par défaut)', () => {
    const good = opt({ isCorrect: true });
    const bad = opt();
    const q = question({ type: QuestionType.SingleChoice, options: [good, bad] });
    const r = buildRevealCommon(q, [rec(good.id, true), rec(good.id, true), rec(bad.id)]);
    expect(r.correct).toEqual([good.id]);
    expect(r.tally.counts).toEqual({ [good.id]: 2, [bad.id]: 1 });
  });

  it('multiple_choice : compte chaque option cochée', () => {
    const a = opt({ isCorrect: true });
    const b = opt({ isCorrect: true });
    const c = opt();
    const q = question({ type: QuestionType.MultipleChoice, options: [a, b, c] });
    const r = buildRevealCommon(q, [rec([a.id, b.id], true), rec([a.id, c.id])]);
    expect(r.correct).toEqual([a.id, b.id]);
    expect(r.tally).toEqual({
      answered: 2,
      right: 1,
      counts: { [a.id]: 2, [b.id]: 1, [c.id]: 1 },
    });
  });

  it('ordering : séquence des ids ; répartition juste/total', () => {
    const o0 = opt({ correctOrderIndex: 0 });
    const o1 = opt({ correctOrderIndex: 1 });
    const q = question({ type: QuestionType.Ordering, options: [o1, o0] }); // ordre stockage mélangé
    const r = buildRevealCommon(q, [rec([o0.id, o1.id], true), rec([o1.id, o0.id])]);
    expect(r.correct).toEqual([o0.id, o1.id]);
    expect(r.tally).toEqual({ answered: 2, right: 1 });
  });

  it('numeric : cible ; répartition juste/total', () => {
    const q = question({ type: QuestionType.Numeric, numericValue: 42 });
    const r = buildRevealCommon(q, [rec(42, true), rec(40)]);
    expect(r.correct).toEqual([42]);
    expect(r.tally).toEqual({ answered: 2, right: 1 });
  });

  it('text_input : réponses normalisées', () => {
    const q = question({ type: QuestionType.TextInput, acceptedAnswersNormalized: ['paris'] });
    const r = buildRevealCommon(q, [rec('Paris', true)]);
    expect(r.correct).toEqual(['paris']);
    expect(r.tally).toEqual({ answered: 1, right: 1 });
  });

  it('poll : aucune bonne réponse, répartition par option', () => {
    const a = opt();
    const b = opt();
    const q = question({ type: QuestionType.Poll, options: [a, b] });
    const r = buildRevealCommon(q, [rec(a.id), rec(a.id), rec(b.id)]);
    expect(r.correct).toEqual([]);
    expect(r.tally.counts).toEqual({ [a.id]: 2, [b.id]: 1 });
  });

  it('answerExplanation: carried at reveal when set, absent otherwise (#5)', () => {
    expect(buildRevealCommon(question(), [])).not.toHaveProperty('answerExplanation');
    const r = buildRevealCommon(question({ answerExplanation: 'Because **Paris**.' }), []);
    expect(r.answerExplanation).toBe('Because **Paris**.');
  });
});

describe('buildRevealCommon — image choice', () => {
  it('single: the right picture, answers counted per picture', () => {
    const good = opt({ isCorrect: true });
    const bad = opt();
    const q = question({ type: QuestionType.ImageChoice, options: [good, bad] });
    const r = buildRevealCommon(q, [rec(good.id, true), rec(bad.id), rec(bad.id)]);
    expect(r.correct).toEqual([good.id]);
    expect(r.tally.counts).toEqual({ [good.id]: 1, [bad.id]: 2 });
  });

  it('multiple: every right picture, each tick counted', () => {
    const [a, b, c, d] = [opt({ isCorrect: true }), opt({ isCorrect: true }), opt(), opt()];
    const q = question({
      type: QuestionType.ImageChoice,
      multiSelect: true,
      options: [a, b, c, d],
    });
    const r = buildRevealCommon(q, [rec([a.id, b.id], true), rec([a.id, c.id])]);
    expect(r.correct).toEqual([a.id, b.id]);
    expect(r.tally.counts).toEqual({ [a.id]: 2, [b.id]: 1, [c.id]: 1, [d.id]: 0 });
  });
});
