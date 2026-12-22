import { OptionColor, OptionShape, QuestionType, type Scoring } from '@quiz-dock/contracts';
import type { SnapshotOption, SnapshotQuestion } from '../game/game.types';
import { questionItem, RESPONSE, responseOf } from './question-item';
import { qtiRuntime } from './qti-runtime';

// ULIDs, as the database gives them: they start with a digit, which a QTI identifier may not.
const ids = [
  '01JFA0000000000000000000A1',
  '01JFA0000000000000000000B2',
  '01JFA0000000000000000000C3',
];

const opt = (i: number, over: Partial<SnapshotOption> = {}): SnapshotOption => ({
  id: ids[i],
  text: `Option <${i}> & "co"`,
  color: OptionColor.Red,
  shape: OptionShape.Triangle,
  media: null,
  isCorrect: false,
  correctOrderIndex: null,
  ...over,
});

const question = (over: Partial<SnapshotQuestion> = {}): SnapshotQuestion => ({
  id: '01JFAQ00000000000000000000',
  orderIndex: 0,
  type: QuestionType.SingleChoice,
  prompt: 'Which one? <b>not markup</b> & more',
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

const three = (right: number[]) => [0, 1, 2].map((i) => opt(i, { isCorrect: right.includes(i) }));
const ordered = () => [
  opt(0, { correctOrderIndex: 2 }),
  opt(1, { correctOrderIndex: 0 }),
  opt(2, { correctOrderIndex: 1 }),
];
const pictures = (right: number[]) =>
  [0, 1, 2].map((i) =>
    opt(i, {
      text: null,
      isCorrect: right.includes(i),
      media: { url: `/media/${i}.webp`, kind: 'image', alt: `Picture ${i}` },
    }),
  );

/** Every preset of today's types (SPECIFICATIONS-ANSWER-MODEL §5), with its variants. */
const PRESETS: [string, SnapshotQuestion][] = [
  ['single choice', question({ options: three([1]) })],
  ['multiple choice', question({ type: QuestionType.MultipleChoice, options: three([0, 2]) })],
  [
    'multiple choice, partial',
    question({
      type: QuestionType.MultipleChoice,
      scoring: 'partial' as Scoring,
      options: three([0, 2]),
    }),
  ],
  ['true or false', question({ type: QuestionType.TrueFalse, options: three([0]).slice(0, 2) })],
  ['image choice, one', question({ type: QuestionType.ImageChoice, options: pictures([2]) })],
  [
    'image choice, several',
    question({ type: QuestionType.ImageChoice, multiSelect: true, options: pictures([0, 1]) }),
  ],
  ['ordering', question({ type: QuestionType.Ordering, options: ordered() })],
  [
    'ordering, partial',
    question({ type: QuestionType.Ordering, scoring: 'partial' as Scoring, options: ordered() }),
  ],
  [
    'text input',
    question({
      type: QuestionType.TextInput,
      acceptedAnswersNormalized: ['paris', 'ville <lumiere>'],
    }),
  ],
  [
    'text input, lenient',
    question({
      type: QuestionType.TextInput,
      scoring: 'lenient' as Scoring,
      acceptedAnswersNormalized: ['paris'],
    }),
  ],
  ['numeric', question({ type: QuestionType.Numeric, numericValue: 1.5, numericTolerance: 0.25 })],
  ['numeric, exact', question({ type: QuestionType.Numeric, numericValue: -3 })],
  [
    'numeric, closest',
    question({ type: QuestionType.Numeric, scoring: 'closest' as Scoring, numericValue: 1000 }),
  ],
  ['poll', question({ type: QuestionType.Poll, options: three([]) })],
];

describe('today’s questions as QTI 3 items', () => {
  it.each(PRESETS)('%s: a valid item, by the engine’s own validation', (_label, q) => {
    const xml = questionItem(q)!;
    const { ok, issues } = qtiRuntime.validate(xml);
    expect(issues.filter((i) => i.severity === 'error')).toEqual([]);
    expect(ok).toBe(true);
  });

  it.each(PRESETS)('%s: its candidate view holds no key', (_label, q) => {
    const view = qtiRuntime.candidateView(questionItem(q)!);
    expect(view.ok).toBe(true);
    const sent = JSON.stringify(view.item);
    for (const secret of [
      'correct',
      'mapping',
      'map-entry',
      'SCORE',
      'quizdock.',
      'paris',
      '1000',
      '1.5',
    ]) {
      expect(sent).not.toContain(secret);
    }
    // The options keep the order the author gave them, never the right one.
    const shown = view.item!.interactions[0].choices.map((c) => c.id);
    expect(shown).toEqual(q.options.map((o) => `C_${o.id}`));
  });

  it('writes texts as text: markup in a prompt or an option is escaped, never read', () => {
    const xml = questionItem(question({ options: three([1]) }))!;
    expect(xml).toContain('&lt;b&gt;not markup&lt;/b&gt; &amp; more');
    expect(xml).toContain('Option &lt;0&gt; &amp; "co"');
    const view = qtiRuntime.candidateView(xml).item!;
    expect(view.interactions[0].choices[0].text).toBe('Option <0> & "co"');
  });

  it('drops what XML cannot hold: a control character in a text never breaks the grading', () => {
    const q = question({
      prompt: 'Bell\u0007 and form\u000C feed, a lone \uD800 surrogate, an emoji 🎉',
      options: [opt(0, { text: 'Tab\u000Bbed', isCorrect: true }), opt(1)],
    });
    const xml = questionItem(q)!;
    expect(qtiRuntime.validate(xml).ok).toBe(true);
    expect(xml).toContain('an emoji 🎉');
    expect(qtiRuntime.score(xml, { [RESPONSE]: responseOf(q, ids[0]) }).credit).toBe(1);
    const text = question({
      type: QuestionType.TextInput,
      prompt: 'Escape\u001B',
      acceptedAnswersNormalized: ['paris'],
    });
    expect(qtiRuntime.score(questionItem(text)!, { [RESPONSE]: 'Paris' }).credit).toBe(1);
  });

  it('gives no item to a step without answers', () => {
    expect(questionItem(question({ type: 'slide' as QuestionType }))).toBeNull();
  });

  it('names options by QTI identifiers, both ways of the answer', () => {
    const q = question({ options: three([1]) });
    expect(responseOf(q, ids[1])).toBe(`C_${ids[1]}`);
    expect(responseOf(q, [ids[0], ids[2]])).toEqual([`C_${ids[0]}`, `C_${ids[2]}`]);
    const text = question({ type: QuestionType.TextInput, acceptedAnswersNormalized: ['paris'] });
    expect(responseOf(text, 'Paris')).toBe('Paris');
    expect(qtiRuntime.score(questionItem(q)!, { [RESPONSE]: responseOf(q, ids[1]) }).credit).toBe(
      1,
    );
  });

  it('a draft without a key grades nothing, and breaks nothing', () => {
    for (const q of [
      question({ options: three([]) }),
      question({ type: QuestionType.Ordering, options: three([]) }),
      question({ type: QuestionType.TextInput }),
      question({ type: QuestionType.Numeric }),
    ]) {
      const xml = questionItem(q)!;
      expect(qtiRuntime.validate(xml).ok).toBe(true);
      const answer = q.options.length ? q.options.map((o) => o.id) : 'x';
      expect(qtiRuntime.score(xml, { [RESPONSE]: responseOf(q, answer) }).credit).toBe(0);
    }
  });
});
