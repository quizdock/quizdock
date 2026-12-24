import { OptionColor, OptionShape, QuestionType, type Scoring } from '@quiz-dock/contracts';
import type { AnswerValue, SnapshotOption, SnapshotQuestion } from '../game/game.types';
import { RESPONSE } from './preset-item';
import { questionItem, responseOf, storedItem } from './question-item';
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
    // What its element says besides is another interaction's: these messages stay as they were.
    expect(view.item!.interactions[0]).not.toHaveProperty('settings');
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

  it('still plays a question made ready before a rule it breaks', () => {
    // Two right options where one is allowed, a target without a tolerance: as they are
    // stored, the engine refuses them; a game writes an item it takes.
    const two = question({ options: three([1, 2]) });
    const bare = question({ type: QuestionType.Numeric, numericValue: 7 });
    for (const [q, answer] of [
      [two, ids[1]],
      [bare, 7],
    ] as const) {
      const xml = questionItem(q)!;
      expect(qtiRuntime.validate(xml).ok).toBe(true);
      expect(qtiRuntime.score(xml, { [RESPONSE]: responseOf(q, answer) }).credit).toBe(1);
      const stored = storedItem({
        ...q,
        scoring: 'standard',
        multiSelect: false,
        options: q.options.map((o) => ({ ...o, mediaId: null, alt: null })),
        acceptedAnswers: [],
      })!;
      expect(qtiRuntime.validate(stored).ok).toBe(false);
    }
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

  it.each<[string, SnapshotQuestion, AnswerValue]>([
    ['a single choice', question({ options: three([]) }), ids[0]],
    [
      'a multiple choice',
      question({ type: QuestionType.MultipleChoice, options: three([]) }),
      [ids[0]],
    ],
    [
      'a partial multiple choice',
      question({
        type: QuestionType.MultipleChoice,
        scoring: 'partial' as Scoring,
        options: three([]),
      }),
      [ids[0]],
    ],
    ['an ordering', question({ type: QuestionType.Ordering, options: three([]) }), ids],
    ['a text', question({ type: QuestionType.TextInput }), 'x'],
    ['a number', question({ type: QuestionType.Numeric }), 1],
  ])(
    'a draft without a key, %s: a fitting answer is taken and grades nothing',
    (_label, q, answer) => {
      const xml = questionItem(q)!;
      expect(qtiRuntime.validate(xml).ok).toBe(true);
      // How it would grade is kept for its author; without a key, it grades nothing.
      expect(xml).not.toContain('qti-correct-response');
      expect(qtiRuntime.score(xml, { [RESPONSE]: responseOf(q, answer) })).toMatchObject({
        accepted: true,
        credit: 0,
      });
    },
  );

  it.each([' ', '\n\t ', '\u0007\u001B', ''])(
    'a prompt with nothing to read (%j) still gives a gradable item',
    (prompt) => {
      const q = question({ prompt, options: three([1]) });
      const xml = questionItem(q)!;
      expect(qtiRuntime.validate(xml).ok).toBe(true);
      expect(qtiRuntime.score(xml, { [RESPONSE]: responseOf(q, ids[1]) }).credit).toBe(1);
    },
  );

  it('an accepted answer that normalises to nothing accepts nothing, the others still do', () => {
    const q = question({
      type: QuestionType.TextInput,
      acceptedAnswersNormalized: ['', 'paris'],
    });
    const xml = questionItem(q)!;
    expect(qtiRuntime.score(xml, { [RESPONSE]: 'Paris' }).credit).toBe(1);
    expect(qtiRuntime.score(xml, { [RESPONSE]: 'Lyon' }).credit).toBe(0);
    // Nothing but empty ones: no key at all, and nothing is right.
    const none = questionItem(
      question({ type: QuestionType.TextInput, acceptedAnswersNormalized: [''] }),
    )!;
    expect(none).not.toContain('qti-correct-response');
    expect(qtiRuntime.score(none, { [RESPONSE]: '\u0301' }).credit).toBe(0);
  });

  it('compares both sides normalised: the item may hold the author’s spelling', () => {
    const q = question({
      type: QuestionType.TextInput,
      acceptedAnswersNormalized: ['Ville  Lumière', 'İstanbul'],
    });
    const xml = questionItem(q)!;
    for (const answer of ['ville lumiere', 'VILLE LUMIÈRE', 'İstanbul', 'istanbul']) {
      expect([answer, qtiRuntime.score(xml, { [RESPONSE]: answer }).credit]).toEqual([answer, 1]);
    }
    expect(qtiRuntime.score(xml, { [RESPONSE]: 'ville' }).credit).toBe(0);
  });

  it('shows an image choice’s pictures on its choices, a typed question in the item’s text', () => {
    const image = qtiRuntime.candidateView(
      questionItem(question({ type: QuestionType.ImageChoice, options: pictures([2]) }))!,
    ).item!;
    expect(image.interactions[0].picture).toBeUndefined();
    expect(image.interactions[0].choices.map((c) => c.picture)).toEqual([
      { src: '/media/0.webp', alt: 'Picture 0' },
      { src: '/media/1.webp', alt: 'Picture 1' },
      { src: '/media/2.webp', alt: 'Picture 2' },
    ]);
    const text = qtiRuntime.candidateView(
      questionItem(
        question({
          type: QuestionType.TextInput,
          prompt: 'Capital of France?',
          acceptedAnswersNormalized: ['paris'],
        }),
      )!,
    ).item!;
    expect(text.interactions[0]).toMatchObject({ kind: 'textEntry', prompt: '' });
    expect(text.text).toBe('Capital of France?');
  });
});
