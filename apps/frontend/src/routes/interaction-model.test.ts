import { interactions, QUESTION_TYPES, stepTypes } from '@quiz-dock/contracts';
import { describe, expect, it } from 'vitest';
import { capsOf } from '@/steps/step-caps';
import type { QuizDetailDtoQuestionsItem } from '../api/generated/model';
import { interactionModel, registerInteractionModel } from './interaction-model';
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
const liveOf = (q: QuizDetailDtoQuestionsItem) => {
  const caps = capsOf(q);
  return interactionModel(caps.interaction).live(q, caps, (id) => `/media/${id}`);
};

describe('what the editor knows of an interaction (SPECIFICATIONS-ANSWER-MODEL §8 quater)', () => {
  it('every interaction a type is answered by is known', () => {
    const unknown = interactionModel('acme.locate');
    for (const d of stepTypes.all()) {
      if (d.interaction) expect(interactionModel(d.interaction), d.name).not.toBe(unknown);
    }
    expect(interactionModel(null)).toBe(unknown);
  });

  it('only an order ranks its options, only a choice has wrong ones to dim', () => {
    const facts = (kind: string) => [
      interactionModel(kind).ranked,
      interactionModel(kind).marksWrong,
    ];
    expect(facts('choice')).toEqual([false, true]);
    expect(facts('order')).toEqual([true, false]);
    expect(facts('textEntry')).toEqual([false, false]);
    expect(facts('acme.locate')).toEqual([false, false]);
  });

  it('takes a new interaction once: one already taken is refused', () => {
    const locate = { ...interactionModel('textEntry'), ranked: true };
    registerInteractionModel('test.locate', locate);
    expect(interactionModel('test.locate')).toBe(locate);
    expect(() => registerInteractionModel('test.locate', locate)).toThrow(/already registered/);
    expect(() => registerInteractionModel('order', locate)).toThrow(/already registered/);
  });
});

describe('what the question’s form sends of its answers, by interaction', () => {
  it('a new interaction sends its own fields once it is declared, and no other file knows it', () => {
    interactions.register({ id: 'test.slider', name: 'slider', fields: () => ['numeric'] });
    stepTypes.register({
      id: 'test.test_slider',
      name: 'test_slider',
      step: 'question',
      interaction: 'slider',
      baseType: 'float',
      graded: true,
      scorings: [],
      defaults: { timeLimitS: 20, icon: 'hash' },
    });
    registerInteractionModel('slider', {
      ...interactionModel(null),
      payload: (v) => ({ numericValue: v.numericValue ?? undefined }),
    });
    const v = values({ type: 'test_slider' as never, numericValue: 40, numericTolerance: 2 });
    expect(answersOf(v)).toEqual({ numericValue: 40 });
  });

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

describe('a question as the preview plays it', () => {
  it('a type that picks or orders without options of its own sends none', () => {
    const v = values();
    const caps = { ...capsOf({ type: 'single_choice' }), options: false };
    expect(interactionModel('choice').payload(v, caps, () => false)).toEqual({});
    expect(interactionModel('order').payload(v, caps, () => false)).toEqual({});
    expect(
      interactionModel('choice').payload(v, { ...caps, options: true }, () => false),
    ).toHaveProperty('options');
  });

  it('a choice offers its options and says the right ones', () => {
    for (const type of ['single_choice', 'multiple_choice', 'true_false', 'image_choice']) {
      const { interaction, correct } = liveOf(stored({ type }));
      expect(interaction, type).toMatchObject({
        kind: 'choice',
        cardinality: type === 'multiple_choice' ? 'multiple' : 'single',
        maxChoices: type === 'multiple_choice' ? 0 : 1,
        baseType: 'identifier',
        graded: true,
      });
      expect(interaction.choices.map((c) => c.id)).toEqual(['a', 'b', 'c']);
      expect(correct).toEqual(['a', 'c']);
    }
    // Where the author sets it, several may be picked.
    expect(liveOf(stored({ type: 'image_choice', multiSelect: true })).interaction).toMatchObject({
      cardinality: 'multiple',
      maxChoices: 0,
    });
  });

  it('pictures are the answers without a text, one still to choose keeping its tile', () => {
    const options = [
      { id: 'a', text: 'kept from before', mediaId: 'm0', alt: 'A cat' },
      { id: 'b', text: null, mediaId: null, alt: null },
    ];
    expect(liveOf(stored({ type: 'image_choice', options })).interaction.choices).toEqual([
      { id: 'a', text: '', picture: { src: '/media/m0', alt: 'A cat' } },
      { id: 'b', text: '', picture: { src: '', alt: '' } },
    ]);
    // A text choice shows its words, and its picture only when it has one.
    expect(liveOf(stored({ options })).interaction.choices).toEqual([
      { id: 'a', text: 'kept from before', picture: { src: '/media/m0', alt: 'A cat' } },
      { id: 'b', text: '' },
    ]);
  });

  it('a poll has no right one', () => {
    const { interaction, correct } = liveOf(stored({ type: 'poll' }));
    expect(interaction).toMatchObject({ kind: 'choice', graded: false });
    expect(correct).toEqual([]);
  });

  it('an order says its options in the right order', () => {
    const { interaction, correct } = liveOf(stored({ type: 'ordering' }));
    expect(interaction).toMatchObject({ kind: 'order', cardinality: 'ordered', maxChoices: 3 });
    expect(interaction.choices.map((c) => c.id)).toEqual(['a', 'b', 'c']);
    expect(correct).toEqual(['b', 'c', 'a']);
  });

  it('a match says its two lists, no item beside its own, and its pairs', () => {
    const options = ['France', 'Italy', 'Spain'].map((text, i) => ({
      id: 'abc'[i],
      orderIndex: i,
      text,
      fields: [{ match: 'Paris' }, { match: 'Rome' }, {}][i],
    }));
    const { interaction, correct } = liveOf(stored({ type: 'matching', options }));
    expect(interaction).toMatchObject({ kind: 'match', cardinality: 'multiple', maxChoices: 3 });
    expect(interaction.choices.map((c) => [c.set, c.id, c.text])).toEqual([
      [0, 'a', 'France'],
      [0, 'b', 'Italy'],
      [0, 'c', 'Spain'],
      [1, 'match:b', 'Rome'],
      [1, 'match:c', ''],
      [1, 'match:a', 'Paris'],
    ]);
    expect(correct).toEqual(['a match:a', 'b match:b', 'c match:c']);
  });

  it('a number says its value, once it has one', () => {
    const { interaction, correct } = liveOf(stored({ type: 'numeric', numericValue: '42.5' }));
    expect(interaction).toMatchObject({ kind: 'textEntry', baseType: 'float', choices: [] });
    expect(correct).toEqual([42.5]);
    expect(liveOf(stored({ type: 'numeric' })).correct).toEqual([]);
  });

  it('a typed text says the answers accepted, as they are compared', () => {
    const acceptedAnswers = [{ text: ' Paris ', normalized: 'paris' }, { text: 'PANAME' }];
    const { interaction, correct } = liveOf(stored({ type: 'text_input', acceptedAnswers }));
    expect(interaction).toMatchObject({ kind: 'textEntry', baseType: 'string', choices: [] });
    expect(correct).toEqual(['paris', 'paname']);
  });

  it('a type from elsewhere has no interaction the screens know, and nothing right', () => {
    expect(liveOf(stored({ type: 'acme.hotspot' }))).toMatchObject({
      interaction: { kind: '', choices: [] },
      correct: [],
    });
  });
});
