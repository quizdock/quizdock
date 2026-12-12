import { stepTypes } from '@quiz-dock/contracts';
import { render } from '@testing-library/react';
import type { ComponentType } from 'react';
import { describe, expect, it } from 'vitest';
import { capsOf } from '@/steps/step-caps';
import type { QuizDetailDtoQuestionsItem } from '../api/generated/model';
import fr from '../i18n/locales/fr/editor.json';
import { answerModeEditor, registerAnswerModeEditor } from './answer-mode-editors';
import { type FormValues, type QuestionFormApi, initialValues } from './question-form-model';

const stored = (over: Record<string, unknown> = {}) =>
  ({
    type: 'numeric',
    options: [],
    acceptedAnswers: [],
    numericValue: null,
    ...over,
  }) as unknown as QuizDetailDtoQuestionsItem;
/** The form as a mode's start reads and writes it. */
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
  const { Summary } = answerModeEditor(caps.answerMode);
  return Summary ? render(<Summary question={q} caps={caps} />).container : null;
};
const stage = (q: QuizDetailDtoQuestionsItem) => {
  const caps = capsOf(q);
  const { Stage } = answerModeEditor(caps.answerMode);
  return Stage ? render(<Stage question={q} caps={caps} />).container : null;
};

describe('an answer mode’s components in the editor (SPECIFICATIONS-STEP-MODEL §3)', () => {
  it('every mode a type answers by has its fields in the form', () => {
    const unknown = answerModeEditor('acme.locate');
    for (const d of stepTypes.all()) {
      if (d.answerMode) expect(answerModeEditor(d.answerMode), d.name).not.toBe(unknown);
    }
    expect(answerModeEditor(null)).toBe(unknown);
    // A mode from elsewhere has nothing of its own to fill or to show.
    const Fields = unknown.Fields as unknown as ComponentType;
    expect(render(<Fields />).container.innerHTML).toBe('');
    expect(unknown.Summary).toBeUndefined();
    expect(unknown.Stage).toBeUndefined();
  });

  it('a type that picks or orders without options of its own has none to write', () => {
    const caps = { ...capsOf({ type: 'single_choice' }), options: false };
    for (const mode of ['pick', 'order']) {
      const Fields = answerModeEditor(mode).Fields as unknown as ComponentType<{ caps: unknown }>;
      expect(render(<Fields caps={caps} />).container.innerHTML, mode).toBe('');
    }
  });

  it('takes a new mode once: a name already taken is refused', () => {
    const locate = { ...answerModeEditor('input') };
    registerAnswerModeEditor('test.locate', locate);
    expect(answerModeEditor('test.locate')).toBe(locate);
    expect(() => registerAnswerModeEditor('test.locate', locate)).toThrow(/already registered/);
    expect(() => registerAnswerModeEditor('pick', locate)).toThrow(/already registered/);
  });

  it('a typed text starts with one line to fill; lines already there stay', () => {
    const start = (type: string, acceptedAnswers: { text: string }[]) => {
      const { form, values } = formOf({ acceptedAnswers });
      const caps = capsOf({ type });
      answerModeEditor(caps.answerMode).starts?.(form, caps);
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
