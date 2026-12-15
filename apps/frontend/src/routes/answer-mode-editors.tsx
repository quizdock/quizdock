import type { Capabilities } from '@quiz-dock/contracts';
import type { useSensors } from '@dnd-kit/core';
import { useStore } from '@tanstack/react-form';
import type { ComponentType } from 'react';
import { useTranslation } from 'react-i18next';
import { FieldMessage } from '@/components/ui/field-message';
import { type FieldIssue, issuesFor } from '@/lib/question-issues';
import type { QuizDetailDtoQuestionsItem } from '../api/generated/model';
import { ImageChoiceOptions } from './image-choice-options';
import { PropertyRow } from './property-row';
import {
  AcceptedAnswersSection,
  NumericSection,
  SECTION_LEGEND,
  TextOptionsSection,
} from './question-answer-sections';
import {
  type OptionValue,
  type QType,
  type QuestionFormApi,
  newOption,
} from './question-form-model';

/**
 * An answer mode's components in the editor (SPECIFICATIONS-STEP-MODEL §3): its answers'
 * fields in the question's form, its own rows in the question's properties, its own
 * line on the stage's preview. A mode is said here once; the form and the read-only
 * views ask this. What it sends and how its options read in a list is its model's
 * (`answer-mode-model`).
 */

export interface AnswerFieldsProps {
  form: QuestionFormApi;
  type: QType;
  caps: Capabilities;
  options: OptionValue[];
  /** Writes the options: their colour, shape and rank follow their place. */
  setOptions: (next: OptionValue[]) => void;
  /** Says an option right or not, by the type's rules. */
  setCorrect: (index: number, checked: boolean) => void;
  /** An answer to remove: the form asks first. */
  onRemoveAsked: (index: number) => void;
  sensors: ReturnType<typeof useSensors>;
  /** What the form has to say of its fields. */
  issues: FieldIssue[];
  /** The form was checked: what is missing shows. */
  checked: boolean;
}

/** A question read, with what its type offers. */
export interface AnswerReadProps {
  question: QuizDetailDtoQuestionsItem;
  caps: Capabilities;
}

export interface AnswerModeEditor {
  /** Its answers' fields in the question's form. */
  Fields: ComponentType<AnswerFieldsProps>;
  /** What a question changed to it starts with, when it must not start empty. */
  starts?: (form: QuestionFormApi, caps: Capabilities) => void;
  /** Its own rows in the question's properties, the options' list apart. */
  Summary?: ComponentType<AnswerReadProps>;
  /** Its own line on the stage's preview, under the options. */
  Stage?: ComponentType<AnswerReadProps>;
}

/** Pictures to pick: each with its alternative text, one or several right. */
function ImageOptionsFields({
  form,
  options,
  setOptions,
  setCorrect,
  sensors,
  issues,
  checked,
}: AnswerFieldsProps) {
  const { t } = useTranslation('editor');
  const multiSelect = useStore(form.store, (s) => s.values.multiSelect);
  return (
    <fieldset id="qf-options" className="flex flex-col gap-2">
      <legend className={SECTION_LEGEND}>{t('questionForm.imagesLegend')}</legend>
      <ImageChoiceOptions
        options={options}
        currentOptions={() => form.getFieldValue('options')}
        multiSelect={multiSelect}
        showErrors={checked}
        sensors={sensors}
        setOptions={setOptions}
        newOption={newOption}
        onCorrect={setCorrect}
        onMultiSelect={(multi) => {
          form.setFieldValue('multiSelect', multi);
          // Back to one right picture: the first one ticked stays.
          if (!multi) {
            const first = options.findIndex((o) => o.isCorrect);
            setOptions(options.map((o, i) => ({ ...o, isCorrect: i === first })));
          }
        }}
      />
      {/* Each picture says what it misses; here, what the whole question does. */}
      <FieldMessage issues={issues.filter((i) => i.field === 'options')} />
    </fieldset>
  );
}

/** Options the author writes: pictures, or texts. */
function OptionsFields(props: AnswerFieldsProps) {
  const { caps, type, options, setOptions, setCorrect, onRemoveAsked, sensors, issues } = props;
  if (caps.mediaOptions) return <ImageOptionsFields {...props} />;
  if (!caps.options) return null;
  return (
    <TextOptionsSection
      type={type}
      options={options}
      setOptions={setOptions}
      onCorrect={setCorrect}
      onRemoveAsked={onRemoveAsked}
      sensors={sensors}
      issues={issuesFor(issues, 'options')}
    />
  );
}

/** A typed answer: the texts accepted, or the number and its tolerance. */
function InputFields({ form, caps, issues }: AnswerFieldsProps) {
  if (caps.inputType === 'text') {
    return <AcceptedAnswersSection form={form} issues={issuesFor(issues, 'acceptedAnswers')} />;
  }
  if (caps.inputType === 'number') return <NumericSection form={form} issues={issues} />;
  return null;
}

function InputSummary({ question: q, caps }: AnswerReadProps) {
  const { t } = useTranslation('editor');
  if (caps.inputType === 'text') {
    return (
      <PropertyRow label={t('questionForm.acceptedAnswersLegend')}>
        {q.acceptedAnswers.map((a) => a.text).join(' · ') || '—'}
      </PropertyRow>
    );
  }
  if (caps.inputType === 'number') {
    return (
      <PropertyRow label={t('questionForm.numericValueLabel')}>
        {q.numericValue ?? '—'}
        {q.numericTolerance && Number(q.numericTolerance) !== 0
          ? ` ${t('questionForm.numericToleranceShown', { value: q.numericTolerance })}`
          : ''}
      </PropertyRow>
    );
  }
  return null;
}

function InputStage({ question, caps }: AnswerReadProps) {
  const { t } = useTranslation('editor');
  if (caps.inputType !== 'number' || question.numericValue == null) return null;
  return (
    <div className="text-lg text-muted-foreground">
      {t('preview.numericTarget', {
        value: question.numericValue,
        tolerance: question.numericTolerance ?? 0,
      })}
    </div>
  );
}

const BUILT_IN: Record<'pick' | 'order' | 'input', AnswerModeEditor> = {
  pick: { Fields: OptionsFields },
  order: { Fields: OptionsFields },
  input: {
    Fields: InputFields,
    // A typed text starts with one line to fill.
    starts: (form, caps) => {
      if (caps.inputType === 'text' && form.state.values.acceptedAnswers.length === 0) {
        form.setFieldValue('acceptedAnswers', [{ text: '' }]);
      }
    },
    Summary: InputSummary,
    Stage: InputStage,
  },
};

const registered = new Map<string, AnswerModeEditor>(Object.entries(BUILT_IN));

/** Adds a mode's components; a name already taken is refused. */
export function registerAnswerModeEditor(mode: string, editor: AnswerModeEditor): void {
  if (registered.has(mode)) throw new Error(`answer mode: "${mode}" is already registered`);
  registered.set(mode, editor);
}

/** A mode the editor was not told of: nothing of its own to fill or to show. */
const UNKNOWN: AnswerModeEditor = { Fields: () => null };

/** A mode's components in the editor, by its name. */
export function answerModeEditor(mode: string | null): AnswerModeEditor {
  return (mode && registered.get(mode)) || UNKNOWN;
}
