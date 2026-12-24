import { FIFTY_PENALTY_DEFAULT, HINT_PENALTY_DEFAULT, elementKinds } from '@quiz-dock/contracts';
import { describe, expect, it } from 'vitest';
import { elementKindUi } from '@/steps/element-kind-ui';
import { newOption } from '../interactions/option-values';
import {
  QUESTION_ELEMENT_EDITORS,
  carriedKinds,
  questionElementEditor,
} from './question-element-editors';
import { type FormValues, type QuestionFormApi, initialValues } from './question-form-model';

/** The form as an editor reads and writes it: its values, set field by field. */
function formOf(over: Partial<FormValues> = {}) {
  const state = { values: { ...initialValues(), ...over } };
  const form = {
    state,
    setFieldValue: (field: keyof FormValues, value: unknown) => {
      state.values = { ...state.values, [field]: value };
    },
  };
  return { form: form as unknown as QuestionFormApi, values: () => state.values };
}
const options = () => [
  newOption(0, 'Paris', true),
  newOption(1, 'Lyon'),
  newOption(2, 'Nice'),
  newOption(3, 'Lille'),
];
const picture = { visual: { kind: 'image' as const, assetId: 'a'.repeat(26) }, audio: null };

describe('how the question’s form holds each kind of element (SPECIFICATIONS-STEP-MODEL §4)', () => {
  it('has an editor for every kind a question carries besides its media', () => {
    const own = elementKinds
      .all()
      .filter((k) => k.steps.includes('question'))
      .map((k) => k.name)
      .filter((name) => !['image', 'video', 'audio'].includes(name));
    expect(Object.keys(QUESTION_ELEMENT_EDITORS).sort()).toEqual([...own].sort());
    expect(questionElementEditor('image')).toBeUndefined();
    expect(questionElementEditor('acme.spark')).toBeUndefined();
  });

  it('a kind has its fields, or is set in the drawer of the kind it is a part of', () => {
    for (const [kind, editor] of Object.entries(QUESTION_ELEMENT_EDITORS)) {
      expect(!!editor.Fields, kind).toBe(!elementKindUi(kind).drawer);
    }
  });

  it('a question starts with none', () => {
    expect(carriedKinds(formOf().values())).toEqual([]);
  });

  it('a hint is put on halfway through the answers, at the default penalty', () => {
    const { form, values } = formOf({ timeLimitS: 45 });
    questionElementEditor('hint')!.add!(form);
    expect(values().hint).toEqual({ text: '', afterS: 22, penaltyPct: HINT_PENALTY_DEFAULT });
    expect(carriedKinds(values())).toEqual(['hint']);
    questionElementEditor('hint')!.remove(form);
    expect(values().hint).toBeNull();
    expect(carriedKinds(values())).toEqual([]);
  });

  it('a 50:50 is put on two thirds through, every wrong answer struck but the last', () => {
    const { form, values } = formOf({ timeLimitS: 30, options: options() });
    questionElementEditor('fifty')!.add!(form);
    expect(values().fifty).toEqual({ afterS: 20, penaltyPct: FIFTY_PENALTY_DEFAULT });
    expect(values().options.map((o) => o.struck)).toEqual([false, true, true, false]);
    expect(carriedKinds(values())).toEqual(['fifty']);
  });

  it('the last wrong answer is the one kept, wherever the right one is', () => {
    const last = options().map((o, i) => ({ ...o, isCorrect: i === 3 }));
    const { form, values } = formOf({ options: last });
    questionElementEditor('fifty')!.add!(form);
    expect(values().options.map((o) => o.struck)).toEqual([true, true, false, false]);
  });

  it('a 50:50 taken away takes its struck answers with it', () => {
    const { form, values } = formOf({ options: options() });
    questionElementEditor('fifty')!.add!(form);
    questionElementEditor('fifty')!.remove(form);
    expect(values().fifty).toBeNull();
    expect(values().options.every((o) => !o.struck)).toBe(true);
    expect(values().options.map((o) => o.text)).toEqual(['Paris', 'Lyon', 'Nice', 'Lille']);
  });

  it('a reveal is its picture’s: over the answers’ time at most, kept with its other settings', () => {
    const { form, values } = formOf({
      media: picture,
      mediaStyle: { fit: 'contain' },
      timeLimitS: 5,
    });
    expect(carriedKinds(values())).toEqual([]);
    questionElementEditor('reveal')!.add!(form);
    expect(values().mediaStyle).toEqual({ fit: 'contain', revealS: 5 });
    expect(carriedKinds(values())).toEqual(['reveal']);
    questionElementEditor('reveal')!.remove(form);
    expect(values().mediaStyle.revealS).toBeUndefined();
    expect(values().mediaStyle.fit).toBe('contain');
    expect(carriedKinds(values())).toEqual([]);
  });

  it('a reveal starts at ten seconds when the answers last longer', () => {
    const { form, values } = formOf({ media: picture, timeLimitS: 60 });
    questionElementEditor('reveal')!.add!(form);
    expect(values().mediaStyle.revealS).toBe(10);
  });

  it('a reveal without a picture is none: a video has nothing to reveal', () => {
    const video = {
      visual: { kind: 'video' as const, source: 'upload' as const, assetId: 'v'.repeat(26) },
      audio: null,
    };
    expect(carriedKinds(formOf({ media: video, mediaStyle: { revealS: 8 } }).values())).toEqual([]);
    expect(carriedKinds(formOf({ media: picture, mediaStyle: { revealS: 8 } }).values())).toEqual([
      'reveal',
    ]);
  });

  it('an explanation is written in its drawer, which opens empty; blank, it is none', () => {
    const editor = questionElementEditor('explanation')!;
    expect(editor.add).toBeUndefined();
    expect(editor.opensEmpty).toBe(true);
    expect(carriedKinds(formOf({ answerExplanation: '   ' }).values())).toEqual([]);
    const { form, values } = formOf({ answerExplanation: 'Because.' });
    expect(carriedKinds(values())).toEqual(['explanation']);
    editor.remove(form);
    expect(values().answerExplanation).toBe('');
  });

  it('a poll explains nothing: it has no right answer', () => {
    const poll = formOf({ type: 'poll', answerExplanation: 'Because.' });
    expect(carriedKinds(poll.values())).toEqual([]);
  });

  it('only the explanation is the question’s content, left by a return to the defaults', () => {
    const content = Object.entries(QUESTION_ELEMENT_EDITORS)
      .filter(([, editor]) => editor.content)
      .map(([kind]) => kind);
    expect(content).toEqual(['explanation']);
    const opens = Object.entries(QUESTION_ELEMENT_EDITORS)
      .filter(([, editor]) => editor.opensEmpty)
      .map(([kind]) => kind);
    expect(opens).toEqual(['explanation']);
  });

  it('says every kind a question carries, in one order', () => {
    const { form, values } = formOf({
      media: picture,
      options: options(),
      answerExplanation: 'Because.',
    });
    for (const kind of ['fifty', 'hint', 'reveal'] as const)
      questionElementEditor(kind)!.add!(form);
    expect(carriedKinds(values())).toEqual(['reveal', 'hint', 'fifty', 'explanation']);
  });
});
