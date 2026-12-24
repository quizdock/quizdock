import { stepTypes } from '@quiz-dock/contracts';
import { render } from '@testing-library/react';
import type { ComponentType } from 'react';
import { describe, expect, it } from 'vitest';
import { capsOf } from '@/steps/step-caps';
import type { QuizDetailDtoQuestionsItem } from '../api/generated/model';
import fr from '../i18n/locales/fr/editor.json';
import {
  type FormValues,
  type QuestionFormApi,
  initialValues,
} from '../routes/question-form-model';
import { interactionEditor, registerInteractionEditor } from './editor';
import { interactionScreens } from './screens';

const stored = (over: Record<string, unknown> = {}) =>
  ({
    type: 'numeric',
    options: [],
    acceptedAnswers: [],
    numericValue: null,
    ...over,
  }) as unknown as QuizDetailDtoQuestionsItem;
/** The form as an interaction's start reads and writes it. */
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
const summary = (q: QuizDetailDtoQuestionsItem) => {
  const caps = capsOf(q);
  const { Summary } = interactionScreens(caps.interaction).read;
  return Summary ? render(<Summary question={q} caps={caps} />).container : null;
};
const stage = (q: QuizDetailDtoQuestionsItem) => {
  const caps = capsOf(q);
  const { Stage } = interactionScreens(caps.interaction).read;
  return Stage ? render(<Stage question={q} caps={caps} />).container : null;
};

describe('an interaction’s components in the editor (SPECIFICATIONS-ANSWER-MODEL §8 septies)', () => {
  it('every interaction a type is answered by has its fields in the form', () => {
    const unknown = interactionEditor('acme.locate');
    for (const d of stepTypes.all()) {
      if (d.interaction) expect(interactionEditor(d.interaction), d.name).not.toBe(unknown);
    }
    expect(interactionEditor(null)).toBe(unknown);
    // An interaction from elsewhere has nothing of its own to fill or to show.
    const Fields = unknown.Fields as unknown as ComponentType;
    expect(render(<Fields />).container.innerHTML).toBe('');
    expect(unknown.payload({} as never, {} as never, () => false)).toEqual({});
  });

  it('a type that picks or orders without options of its own has none to write', () => {
    const caps = { ...capsOf({ type: 'single_choice' }), options: false };
    for (const kind of ['choice', 'order']) {
      const Fields = interactionEditor(kind).Fields as unknown as ComponentType<{ caps: unknown }>;
      expect(render(<Fields caps={caps} />).container.innerHTML, kind).toBe('');
    }
  });

  it('takes a new interaction once: one already taken is refused', () => {
    const locate = { ...interactionEditor('textEntry') };
    registerInteractionEditor('test.locate', locate);
    expect(interactionEditor('test.locate')).toBe(locate);
    expect(() => registerInteractionEditor('test.locate', locate)).toThrow(/already registered/);
    expect(() => registerInteractionEditor('choice', locate)).toThrow(/already registered/);
  });

  it('a typed text starts with one line to fill; lines already there stay', () => {
    const start = (type: string, acceptedAnswers: { text: string }[]) => {
      const { form, values } = formOf({ acceptedAnswers });
      const caps = capsOf({ type });
      interactionEditor(caps.interaction).starts?.(form, caps);
      return values().acceptedAnswers;
    };
    expect(start('text_input', [])).toEqual([{ text: '' }]);
    expect(start('text_input', [{ text: 'Paris' }])).toEqual([{ text: 'Paris' }]);
    // A number, a choice, an order need no line.
    for (const type of ['numeric', 'single_choice', 'ordering']) {
      expect(start(type, []), type).toEqual([]);
    }
  });

  it('a typed text’s properties say the answers accepted, or that none is', () => {
    const some = summary(
      stored({ type: 'text_input', acceptedAnswers: [{ text: 'Paris' }, { text: 'Paname' }] }),
    )!;
    expect(some.querySelector('dt')!.textContent).toBe(fr.questionForm.acceptedAnswersLegend);
    expect(some.querySelector('dd')!.textContent).toBe('Paris · Paname');
    expect(summary(stored({ type: 'text_input' }))!.querySelector('dd')!.textContent).toBe('—');
  });

  it('a number’s properties say its value, and its tolerance when it has one', () => {
    const exact = summary(stored({ numericValue: '42', numericTolerance: '0' }))!;
    expect(exact.querySelector('dt')!.textContent).toBe(fr.questionForm.numericValueLabel);
    expect(exact.querySelector('dd')!.textContent).toBe('42');
    const about = summary(stored({ numericValue: '42', numericTolerance: '2.5' }))!;
    expect(about.querySelector('dd')!.textContent).toBe(
      `42 (${fr.questionForm.numericToleranceLabel} 2.5)`,
    );
    expect(summary(stored())!.querySelector('dd')!.textContent).toBe('—');
  });

  it('a choice and an order have no row of their own: their options’ list says it all', () => {
    for (const type of ['single_choice', 'poll', 'image_choice', 'ordering']) {
      expect(summary(stored({ type })), type).toBeNull();
      expect(stage(stored({ type })), type).toBeNull();
    }
  });

  it('a number’s target is said on the stage’s preview once it has one', () => {
    const target = stage(stored({ numericValue: '42', numericTolerance: '2' }))!;
    expect(target.textContent).toBe('Cible : 42 (± 2)');
    expect(stage(stored({ numericValue: '42' }))!.textContent).toBe('Cible : 42 (± 0)');
    expect(stage(stored())!.innerHTML).toBe('');
    // A typed text has no target: its accepted answers are the stage's own line.
    expect(stage(stored({ type: 'text_input', numericValue: '42' }))!.innerHTML).toBe('');
  });
});
