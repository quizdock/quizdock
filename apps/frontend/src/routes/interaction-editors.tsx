import type { Capabilities } from '@quiz-dock/contracts';
import type { useSensors } from '@dnd-kit/core';
import { useStore } from '@tanstack/react-form';
import type { ComponentType } from 'react';
import { useTranslation } from 'react-i18next';
import { FieldMessage } from '@/components/ui/field-message';
import { type FieldIssue, issuesFor } from '@/lib/question-issues';
import type { QuizDetailDtoQuestionsItem } from '../api/generated/model';
import { ImageChoiceOptions } from './image-choice-options';
import { PAIR_WORDS, PairSide } from './match-editor';
import { PropertyRow } from './property-row';
import {
  AcceptedAnswersSection,
  NumericSection,
  type OptionPart,
  type OptionWords,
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
 * An interaction's components in the editor (SPECIFICATIONS-ANSWER-MODEL §8 quater): its answers'
 * fields in the question's form, its own rows in the question's properties, its own
 * line on the stage's preview. An interaction is said here once; the form and the read-only
 * views ask this. What it sends and how its options read in a list is its model's
 * (`interaction-model`).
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

export interface InteractionEditor {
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

/** Options the author writes: pictures, or texts; `Part` for the fields an interaction alone has. */
function OptionsFields(props: AnswerFieldsProps & { words?: OptionWords; Part?: OptionPart }) {
  const { words, Part } = props;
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
      words={words}
      Part={Part}
    />
  );
}

/** Options that go in pairs, each with its other side. */
function PairsFields(props: AnswerFieldsProps) {
  return <OptionsFields {...props} words={PAIR_WORDS} Part={PairSide} />;
}

/** The texts accepted, one a line. */
function TextFields({ form, issues }: AnswerFieldsProps) {
  return <AcceptedAnswersSection form={form} issues={issuesFor(issues, 'acceptedAnswers')} />;
}

function TextSummary({ question: q }: AnswerReadProps) {
  const { t } = useTranslation('editor');
  return (
    <PropertyRow label={t('questionForm.acceptedAnswersLegend')}>
      {q.acceptedAnswers.map((a) => a.text).join(' · ') || '—'}
    </PropertyRow>
  );
}

/** The number expected and its tolerance. */
function NumberFields({ form, issues }: AnswerFieldsProps) {
  return <NumericSection form={form} issues={issues} />;
}

function NumberSummary({ question: q }: AnswerReadProps) {
  const { t } = useTranslation('editor');
  return (
    <PropertyRow label={t('questionForm.numericValueLabel')}>
      {q.numericValue ?? '—'}
      {q.numericTolerance && Number(q.numericTolerance) !== 0
        ? ` ${t('questionForm.numericToleranceShown', { value: q.numericTolerance })}`
        : ''}
    </PropertyRow>
  );
}

function NumberStage({ question }: AnswerReadProps) {
  const { t } = useTranslation('editor');
  if (question.numericValue == null) return null;
  return (
    <div className="text-lg text-muted-foreground">
      {t('preview.numericTarget', {
        value: question.numericValue,
        tolerance: question.numericTolerance ?? 0,
      })}
    </div>
  );
}

/** A typed answer, by what is typed. */
const TYPED: Record<string, InteractionEditor> = {
  string: {
    Fields: TextFields,
    // It starts with one line to fill.
    starts: (form) => {
      if (form.state.values.acceptedAnswers.length === 0) {
        form.setFieldValue('acceptedAnswers', [{ text: '' }]);
      }
    },
    Summary: TextSummary,
  },
  float: { Fields: NumberFields, Summary: NumberSummary, Stage: NumberStage },
};
const typedOf = (caps: Capabilities): InteractionEditor => TYPED[caps.baseType ?? ''] ?? UNKNOWN;

const BUILT_IN: Record<'choice' | 'order' | 'match' | 'textEntry', InteractionEditor> = {
  choice: { Fields: OptionsFields },
  order: { Fields: OptionsFields },
  match: { Fields: PairsFields },
  textEntry: {
    Fields: (props) => {
      const { Fields } = typedOf(props.caps);
      return <Fields {...props} />;
    },
    starts: (form, caps) => typedOf(caps).starts?.(form, caps),
    Summary: (props) => {
      const { Summary } = typedOf(props.caps);
      return Summary ? <Summary {...props} /> : null;
    },
    Stage: (props) => {
      const { Stage } = typedOf(props.caps);
      return Stage ? <Stage {...props} /> : null;
    },
  },
};

const registered = new Map<string, InteractionEditor>(Object.entries(BUILT_IN));

/** Adds an interaction's components; one already taken is refused. */
export function registerInteractionEditor(kind: string, editor: InteractionEditor): void {
  if (registered.has(kind)) throw new Error(`interaction: "${kind}" is already registered`);
  registered.set(kind, editor);
}

/** An interaction the editor was not told of: nothing of its own to fill or to show. */
const UNKNOWN: InteractionEditor = { Fields: () => null };

/** An interaction's components in the editor, by its kind. */
export function interactionEditor(kind: string | null): InteractionEditor {
  return (kind && registered.get(kind)) || UNKNOWN;
}
