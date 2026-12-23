import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { OptionColor, OptionShape, QuestionType, type QuestionScoring } from '@quiz-dock/contracts';
import type { AnswerRecord, SnapshotOption, SnapshotQuestion } from './game.types';
import { isGraded, liveOf, withLive } from './live-question';
import { buildRevealCommon, tallyOf } from './reveal';
import { scoreAnswer } from './scoring';

const opt = (id: string, over: Partial<SnapshotOption> = {}): SnapshotOption => ({
  id,
  text: id.toUpperCase(),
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

const picture = (n: number) => ({
  url: `/api/v1/media/${n}`,
  kind: 'image' as const,
  alt: `P${n}`,
});

describe('a question as its game plays it, read from its item', () => {
  it.each<[string, Partial<SnapshotQuestion>, object, unknown[]]>([
    [
      'single choice',
      { options: [opt('a', { isCorrect: true }), opt('b')] },
      {
        kind: 'choice',
        cardinality: 'single',
        baseType: 'identifier',
        maxChoices: 1,
        graded: true,
      },
      ['a'],
    ],
    [
      'multiple choice',
      {
        type: QuestionType.MultipleChoice,
        options: [opt('a', { isCorrect: true }), opt('b'), opt('c', { isCorrect: true })],
      },
      { kind: 'choice', cardinality: 'multiple', maxChoices: 0, graded: true },
      ['a', 'c'],
    ],
    [
      'ordering',
      {
        type: QuestionType.Ordering,
        options: [opt('a', { correctOrderIndex: 1 }), opt('b', { correctOrderIndex: 0 })],
      },
      { kind: 'order', cardinality: 'ordered', graded: true },
      ['b', 'a'],
    ],
    [
      'text',
      { type: QuestionType.TextInput, acceptedAnswersNormalized: ['paris', 'lutece'] },
      { kind: 'textEntry', cardinality: 'single', baseType: 'string', graded: true, choices: [] },
      ['paris', 'lutece'],
    ],
    [
      'numeric',
      { type: QuestionType.Numeric, numericValue: 0, numericTolerance: 1 },
      { kind: 'textEntry', baseType: 'float', graded: true },
      [0],
    ],
    ['poll', { type: QuestionType.Poll, options: [opt('a'), opt('b')] }, { graded: false }, []],
  ])('%s', (_label, over, interaction, correct) => {
    const live = liveOf(question(over));
    expect(live.interaction).toMatchObject(interaction);
    expect(live.correct).toEqual(correct);
    // Nothing of the key in what the start sends.
    expect(JSON.stringify(live.interaction)).not.toMatch(/correct/i);
  });

  it('gives each choice its words as written, its tile and its picture', () => {
    const { interaction } = liveOf(
      question({
        type: QuestionType.ImageChoice,
        options: [
          opt('a', { text: null, media: picture(1), isCorrect: true }),
          opt('b', { text: null, media: picture(2) }),
        ],
      }),
    );
    expect(interaction.choices[0]).toEqual({
      id: 'a',
      text: '',
      picture: { src: '/api/v1/media/1', alt: 'P1' },
      color: 'red',
      shape: 'triangle',
    });
    const words = liveOf(
      question({
        options: [
          opt('a', { text: 'two  spaces\nand a line', isCorrect: true }),
          opt('b', { text: '' }),
        ],
      }),
    );
    expect(words.interaction.choices.map((c) => c.text)).toEqual(['two  spaces\nand a line', '']);
  });

  it('freezes with the question what it would read from it', () => {
    const q = question({ options: [opt('C_a', { isCorrect: true }), opt('C_b')] });
    const frozen = withLive(q);
    expect({ interaction: frozen.interaction, correct: frozen.correct }).toEqual(liveOf(q));
    expect(frozen.correct).toEqual(['C_a']);
  });

  it('keeps out of the engine a value the question cannot take: refused, the streak untouched', () => {
    const q = question({ options: [opt('a', { isCorrect: true }), opt('b')] });
    const submit = (answer: AnswerRecord['answer']) =>
      scoreAnswer({ question: q, answer, tMs: 0, prevStreak: 3 });
    for (const answer of ['nobody', ['a', 'b'], 42]) {
      expect(submit(answer)).toMatchObject({ refused: true, newStreak: 3, points: 0 });
    }
    expect(submit('b')).toMatchObject({ correct: false, newStreak: 0 });
    expect(submit('b')).not.toHaveProperty('refused');
  });
});

describe('the tally of a question', () => {
  it('counts people, not ticks: several right options found by one person are one', () => {
    const q = question({
      type: QuestionType.MultipleChoice,
      options: [opt('a', { isCorrect: true }), opt('b', { isCorrect: true }), opt('c')],
    });
    expect(tallyOf(q, [rec(['a', 'b'], true), rec(['a', 'b'], true), rec(['a', 'c'])])).toEqual({
      answered: 3,
      right: 2,
      counts: { a: 3, b: 2, c: 1 },
    });
  });

  it('has no count by value where there is none to tell apart', () => {
    for (const q of [
      question({ type: QuestionType.Numeric, numericValue: 3, numericTolerance: 0 }),
      question({ type: QuestionType.TextInput, acceptedAnswersNormalized: ['x'] }),
      question({
        type: QuestionType.Ordering,
        options: [opt('a', { correctOrderIndex: 0 }), opt('b', { correctOrderIndex: 1 })],
      }),
    ]) {
      expect(tallyOf(q, [rec('x', true)])).toEqual({ answered: 1, right: 1 });
    }
  });
});

/** Interactions no code of the engine names: the item alone says how they play. */
describe('an item the engine has never heard of', () => {
  const foreign = (name: string) =>
    question({
      type: name as QuestionType,
      scoring: 'standard' as QuestionScoring,
      item: readFileSync(join(__dirname, '..', 'qti', 'testing', 'items', `${name}.xml`), 'utf8'),
    });

  it('a match: its two sides, its pairs graded, counted and revealed', () => {
    const q = foreign('match');
    const { interaction, correct } = liveOf(q);
    expect(interaction).toMatchObject({
      kind: 'match',
      baseType: 'directedPair',
      maxChoices: 3,
      graded: true,
    });
    expect(interaction.choices.map((c) => [c.id, c.text, c.set])).toContainEqual([
      'FR',
      'France',
      0,
    ]);
    expect(interaction.choices[0]).not.toHaveProperty('color');
    expect(correct).toEqual(['FR PARIS', 'IT ROME', 'ES MADRID']);
    const score = scoreAnswer({ question: q, answer: ['FR PARIS'], tMs: 0, prevStreak: 0 });
    expect(score.credit).toBeCloseTo(1 / 3);
    expect(score.points).toBe(333);
    const reveal = buildRevealCommon(q, [rec(correct as string[], true), rec(['FR PARIS'])]);
    expect(reveal.tally).toEqual({
      answered: 2,
      right: 1,
      counts: { 'FR PARIS': 2, 'IT ROME': 1, 'ES MADRID': 1 },
    });
  });

  it('a hotspot: its picture and its areas, a right one among them', () => {
    const q = foreign('hotspot');
    const { interaction, correct } = liveOf(q);
    expect(interaction).toMatchObject({ kind: 'hotspot', picture: { width: 400, height: 300 } });
    expect(interaction.choices[0].area?.shape).toBe('circle');
    expect(correct).toEqual(['LIGHTHOUSE']);
    expect(isGraded(q)).toBe(true);
    expect(scoreAnswer({ question: q, answer: 'LIGHTHOUSE', tMs: 0, prevStreak: 0 }).points).toBe(
      1000,
    );
    expect(buildRevealCommon(q, [rec('BOAT')]).tally.counts).toEqual({
      LIGHTHOUSE: 0,
      BOAT: 1,
      HOUSE: 0,
    });
  });
});
