import type { QuestionMedia } from '@quiz-dock/contracts';
import { useStore } from '@tanstack/react-form';
import { useTranslation } from 'react-i18next';
import { FieldMessage } from '@/components/ui/field-message';
import type { FormValues } from '../../routes/question-form-model';
import type { AnswerFieldsProps, AnswerPayload, InteractionEditor, OptionPayload } from '../editor';
import { optionsToSend } from '../editor-parts';
import { OptionRows, SECTION_LEGEND } from '../option-rows';
import { newOption, type OptionValue } from '../option-values';
import { ImageChoiceOptions } from './image-choice-options';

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

/** Pictures sent as the answers. */
function picturesToSend(v: FormValues, struck: (o: OptionValue) => boolean): AnswerPayload {
  return {
    // The answers are the pictures: no visual of the question's own.
    media: { visual: null, audio: v.media.audio } as QuestionMedia,
    multiSelect: v.multiSelect,
    options: v.options.map((o) => ({
      mediaId: o.mediaId ?? undefined,
      alt: o.alt.trim(),
      color: o.color as OptionPayload['color'],
      shape: o.shape as OptionPayload['shape'],
      isCorrect: o.isCorrect,
      struck: struck(o) || undefined,
    })),
  };
}

/** Options to pick, one or several: texts, or pictures. */
export const choice: InteractionEditor = {
  payload: (v, caps, struck) =>
    caps.mediaOptions ? picturesToSend(v, struck) : optionsToSend(v, caps, struck),
  Fields: (props) =>
    props.caps.mediaOptions ? <ImageOptionsFields {...props} /> : <OptionRows {...props} />,
  fixedOptions: {
    // "True" ticked: the most common answer is one click away.
    true_false: [
      { label: 'questionForm.trueOption', correct: true },
      { label: 'questionForm.falseOption' },
    ],
  },
};
