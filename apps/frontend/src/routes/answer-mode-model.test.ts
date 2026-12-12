import { QUESTION_TYPES, type QuestionStartPayload, stepTypes } from '@quiz-dock/contracts';
import { describe, expect, it } from 'vitest';
import { capsOf } from '@/steps/step-caps';
import type { QuizDetailDtoQuestionsItem } from '../api/generated/model';
import { answerModeModel, registerAnswerModeModel } from './answer-mode-model';
import { type FormValues, buildPayload, initialValues, newOption } from './question-form-model';

const ID = (c: string) => c.repeat(26);
const values = (over: Partial<FormValues> = {}): FormValues => ({
  ...initialValues(),
  options: [newOption(0, 'Paris', true), newOption(1, 'Lyon'), newOption(2, 'Nice')],
  ...over,
});
/** The answers a payload carries, the question's own fields left out. */
const answersOf = (v: FormValues) => {
  const { options, multiSelect, acceptedAnswers, numericValue, numericTolerance } = buildPayload(
    v,
  ) as Record<string, unknown>;
  return JSON.parse(
    JSON.stringify({ options, multiSelect, acceptedAnswers, numericValue, numericTolerance }),
  );
};
const stored = (over: Record<string, unknown> = {}) =>
  ({
    id: 'q1',
    type: 'single_choice',
    options: [
      { id: 'a', orderIndex: 0, isCorrect: true, correctOrderIndex: 2 },
      { id: 'b', orderIndex: 1, isCorrect: false, correctOrderIndex: 0 },
      { id: 'c', orderIndex: 2, isCorrect: true, correctOrderIndex: 1 },
    ],
    acceptedAnswers: [],
    numericValue: null,
    ...over,
  }) as unknown as QuizDetailDtoQuestionsItem;
const live = { options: [{ id: 'a' }, { id: 'b' }, { id: 'c' }] } as QuestionStartPayload;
const revealOf = (q: QuizDetailDtoQuestionsItem) => {
  const caps = capsOf(q);
  return answerModeModel(caps.answerMode).reveal(q, live, caps);
};

describe('what the editor knows of an answer mode (SPECIFICATIONS-STEP-MODEL §3)', () => {
  it('every mode a type answers by is known', () => {
    const unknown = answerModeModel('acme.locate');
    for (const d of stepTypes.all()) {
      if (d.answerMode) expect(answerModeModel(d.answerMode), d.name).not.toBe(unknown);
    }
    expect(answerModeModel(null)).toBe(unknown);
  });

  it('only an order ranks its options, only a choice has wrong ones to dim', () => {
    const facts = (mode: string) => [
      answerModeModel(mode).ranked,
      answerModeModel(mode).marksWrong,
    ];
    expect(facts('pick')).toEqual([false, true]);
    expect(facts('order')).toEqual([true, false]);
    expect(facts('input')).toEqual([false, false]);
    expect(facts('acme.locate')).toEqual([false, false]);
  });

  it('takes a new mode once: a name already taken is refused', () => {
    const locate = { ...answerModeModel('input'), ranked: true };
    registerAnswerModeModel('test.locate', locate);
    expect(answerModeModel('test.locate')).toBe(locate);
    expect(() => registerAnswerModeModel('test.locate', locate)).toThrow(/already registered/);
    expect(() => registerAnswerModeModel('order', locate)).toThrow(/already registered/);
  });
});

describe('what the question’s form sends of its answers, by answer mode', () => {
  const option = (text: string, slot: number, isCorrect: boolean) => ({
    text,
    color: newOption(slot).color,
    shape: newOption(slot).shape,
    isCorrect,
  });

  it.each(['single_choice', 'multiple_choice', 'true_false', 'poll'] as const)(
    '%s sends its options: text, colour, shape, whether right; no rank',
    (type) => {
      expect(answersOf(values({ type }))).toEqual({
        options: [option('Paris', 0, true), option('Lyon', 1, false), option('Nice', 2, false)],
      });
    },
  );

  it('an order sends each option’s place in the right order too', () => {
    const options = values().options.map((o, i) => ({ ...o, correctOrderIndex: 2 - i }));
    expect(answersOf(values({ type: 'ordering', options }))).toEqual({
      options: [
        { ...option('Paris', 0, true), correctOrderIndex: 2 },
        { ...option('Lyon', 1, false), correctOrderIndex: 1 },
        { ...option('Nice', 2, false), correctOrderIndex: 0 },
      ],
    });
  });

  it('a text option keeps a picture it already holds, and an empty text is not sent', () => {
    const options = [{ ...newOption(0, '', true), mediaId: ID('m') }, newOption(1, 'Lyon')];
    expect(answersOf(values({ options })).options).toEqual([
      { mediaId: ID('m'), color: options[0].color, shape: options[0].shape, isCorrect: true },
      option('Lyon', 1, false),
    ]);
  });

  it('pictures send each one with its alternative text, whether several may be right, and no text', () => {
    const options = [
      { ...newOption(0, 'ignored', true), mediaId: ID('a'), alt: ' A cat ' },
      { ...newOption(1), mediaId: ID('b'), alt: 'A dog' },
    ];
    const sent = answersOf(values({ type: 'image_choice', options, multiSelect: true }));
    expect(sent).toEqual({
      multiSelect: true,
      options: [
        {
          mediaId: ID('a'),
          alt: 'A cat',
          color: options[0].color,
          shape: options[0].shape,
          isCorrect: true,
        },
        {
          mediaId: ID('b'),
          alt: 'A dog',
          color: options[1].color,
          shape: options[1].shape,
          isCorrect: false,
        },
      ],
    });
  });

  it('pictures are the answers: the question keeps its sound and gives up its visual', () => {
    const audio = { assetId: ID('s'), origin: 'upload' as const, durationMs: 4000, peaks: [1] };
    const media = { visual: { kind: 'image' as const, assetId: ID('v') }, audio };
    const pictures = buildPayload(values({ type: 'image_choice', media })) as { media: unknown };
    expect(pictures.media).toEqual({ visual: null, audio });
    const texts = buildPayload(values({ type: 'single_choice', media })) as { media: unknown };
    expect(texts.media).toEqual(media);
  });

  it('only a type the author sets it on says whether several may be right', () => {
    for (const type of QUESTION_TYPES.filter((name) => name !== 'image_choice')) {
      expect(answersOf(values({ type, multiSelect: true })), type).not.toHaveProperty(
        'multiSelect',
      );
    }
  });

  it('a typed text sends the texts accepted, the blank lines left out', () => {
    const acceptedAnswers = [{ text: 'Paris' }, { text: '   ' }, { text: 'Paname' }];
    expect(answersOf(values({ type: 'text_input', acceptedAnswers }))).toEqual({
      acceptedAnswers: [{ text: 'Paris' }, { text: 'Paname' }],
    });
  });

  it('a number sends its value and its tolerance, never below zero', () => {
    const numeric = (over: Partial<FormValues>) => answersOf(values({ type: 'numeric', ...over }));
    expect(numeric({ numericValue: 42, numericTolerance: 2 })).toEqual({
      numericValue: 42,
      numericTolerance: 2,
    });
    expect(numeric({ numericValue: 42, numericTolerance: -3 }).numericTolerance).toBe(0);
    // Not set yet: neither is sent.
    expect(numeric({ numericValue: null, numericTolerance: null })).toEqual({});
  });

  it('a typed answer sends no options, a choice no typed answers', () => {
    const acceptedAnswers = [{ text: 'Paris' }];
    expect(answersOf(values({ type: 'text_input', acceptedAnswers }))).not.toHaveProperty(
      'options',
    );
    expect(answersOf(values({ type: 'numeric', numericValue: 1 }))).not.toHaveProperty('options');
    const choice = answersOf(values({ type: 'single_choice', acceptedAnswers, numericValue: 1 }));
    expect(Object.keys(choice)).toEqual(['options']);
  });

  it('the answers the 50:50 strikes are said with it only, and never a right one', () => {
    const options = values().options.map((o) => ({ ...o, struck: true }));
    const fifty = { afterS: 10, penaltyPct: 50 };
    const struck = (v: FormValues) =>
      (answersOf(v).options as { struck?: boolean }[]).map((o) => !!o.struck);
    expect(struck(values({ options, fifty }))).toEqual([false, true, true]);
    expect(struck(values({ options, fifty: null }))).toEqual([false, false, false]);
    // A type the 50:50 does not go on: its marks are not sent.
    expect(struck(values({ type: 'ordering', options, fifty }))).toEqual([false, false, false]);
  });

  it('a type from elsewhere sends none of them', () => {
    expect(answersOf(values({ type: 'acme.hotspot' as never }))).toEqual({});
  });
});

describe('the right answer as the preview reveals it, nobody having answered', () => {
  it('a type that picks or orders without options of its own sends none', () => {
    const v = values();
    const caps = { ...capsOf({ type: 'single_choice' }), options: false };
    expect(answerModeModel('pick').payload(v, caps, () => false)).toEqual({});
    expect(answerModeModel('order').payload(v, caps, () => false)).toEqual({});
    expect(
      answerModeModel('pick').payload(v, { ...caps, options: true }, () => false),
    ).toHaveProperty('options');
  });

  it('a choice counts nobody on each option and says the right ones', () => {
    for (const type of ['single_choice', 'multiple_choice', 'true_false', 'image_choice']) {
      expect(revealOf(stored({ type })), type).toEqual({
        distribution: { a: 0, b: 0, c: 0 },
        correctOptionIds: ['a', 'c'],
      });
    }
  });

  it('a poll counts nobody on each option and has no right one', () => {
    expect(revealOf(stored({ type: 'poll' }))).toEqual({ distribution: { a: 0, b: 0, c: 0 } });
  });

  it('an order says its options in the right order', () => {
    expect(revealOf(stored({ type: 'ordering' }))).toEqual({
      distribution: { correct: 0, incorrect: 0 },
      correctValue: ['b', 'c', 'a'],
    });
  });

  it('a number says its value, once it has one', () => {
    expect(revealOf(stored({ type: 'numeric', numericValue: '42.5' }))).toEqual({
      distribution: { correct: 0, incorrect: 0 },
      correctValue: 42.5,
    });
    expect(revealOf(stored({ type: 'numeric' }))).toEqual({
      distribution: { correct: 0, incorrect: 0 },
    });
  });

  it('a typed text says the answers accepted, as they are compared', () => {
    const acceptedAnswers = [{ text: ' Paris ', normalized: 'paris' }, { text: 'PANAME' }];
    expect(revealOf(stored({ type: 'text_input', acceptedAnswers }))).toEqual({
      distribution: { correct: 0, incorrect: 0 },
      correctValue: ['paris', 'paname'],
    });
  });

  it('a type from elsewhere reveals nothing as right', () => {
    expect(revealOf(stored({ type: 'acme.hotspot' }))).toEqual({
      distribution: { correct: 0, incorrect: 0 },
    });
  });
});
