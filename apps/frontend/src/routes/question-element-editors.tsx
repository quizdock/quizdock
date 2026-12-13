import {
  type Capabilities,
  type ElementKindName,
  FIFTY_PENALTY_DEFAULT,
  HINT_PENALTY_DEFAULT,
} from '@quiz-dock/contracts';
import type { ComponentType } from 'react';
import { useTranslation } from 'react-i18next';
import { MarkdownEditor } from '@/components/markdown-editor';
import { capsOf } from '@/steps/step-caps';
import { FiftyFields } from './fifty-fields';
import { HintFields } from './hint-fields';
import { REVEAL_DEFAULT_S } from './picture-style-fields';
import type { FormValues, QuestionFormApi } from './question-form-model';

/**
 * How the question's form holds an element of a kind (SPECIFICATIONS-STEP-MODEL §4):
 * whether the question carries one, how one is put on and taken away, its fields in the
 * timeline's drawer. A kind is said here once; the timeline's section tests no name.
 * The step's own media (its picture, its video, its sound) are that section's, as a
 * slide's are.
 */
export interface QuestionElementEditor {
  /** Whether the question carries one. */
  present: (v: FormValues, caps: Capabilities) => boolean;
  /** Puts one on, at its starting values; without it, its drawer opens to be filled. */
  add?: (form: QuestionFormApi) => void;
  /** Takes it away, with what goes with it. */
  remove: (form: QuestionFormApi) => void;
  /** Its drawer opens before there is one: writing in it makes it. */
  opensEmpty?: boolean;
  /**
   * It is the question's content, as its prompt is: bringing the timeline back to the
   * type's defaults leaves it.
   */
  content?: boolean;
  /** Its fields in its drawer. */
  Fields?: ComponentType<{ form: QuestionFormApi; timeLimitS: number }>;
}

function ExplanationFields({ form }: { form: QuestionFormApi }) {
  const { t } = useTranslation('editor');
  return (
    <>
      <form.Field name="answerExplanation">
        {(field) => (
          <MarkdownEditor
            aria-label={t('questionForm.answerExplanationLabel')}
            value={field.state.value}
            onChange={field.handleChange}
            placeholder={t('questionForm.answerExplanationPlaceholder')}
          />
        )}
      </form.Field>
      <p className="text-muted-foreground text-xs">{t('timeline.explanationHint')}</p>
    </>
  );
}

export const QUESTION_ELEMENT_EDITORS: Partial<Record<ElementKindName, QuestionElementEditor>> = {
  reveal: {
    present: (v) => v.media.visual?.kind === 'image' && !!v.mediaStyle.revealS,
    add: (form) => {
      const { mediaStyle, timeLimitS } = form.state.values;
      form.setFieldValue('mediaStyle', {
        ...mediaStyle,
        revealS: Math.min(REVEAL_DEFAULT_S, timeLimitS),
      });
    },
    remove: (form) =>
      form.setFieldValue('mediaStyle', { ...form.state.values.mediaStyle, revealS: undefined }),
  },
  hint: {
    present: (v) => !!v.hint,
    // Halfway through the answers, at the default penalty: a starting point.
    add: (form) =>
      form.setFieldValue('hint', {
        text: '',
        afterS: Math.floor(form.state.values.timeLimitS / 2),
        penaltyPct: HINT_PENALTY_DEFAULT,
      }),
    remove: (form) => form.setFieldValue('hint', null),
    Fields: HintFields,
  },
  fifty: {
    present: (v) => !!v.fifty,
    // Two thirds through the answers, every wrong answer struck but the last: a starting
    // point the author changes at will.
    add: (form) => {
      const { options, timeLimitS } = form.state.values;
      const lastWrong = options.reduce((last, o, i) => (o.isCorrect ? last : i), -1);
      form.setFieldValue('fifty', {
        afterS: Math.floor((timeLimitS * 2) / 3),
        penaltyPct: FIFTY_PENALTY_DEFAULT,
      });
      form.setFieldValue(
        'options',
        options.map((o, i) => ({ ...o, struck: !o.isCorrect && i !== lastWrong })),
      );
    },
    // Taken away, its struck answers go with it.
    remove: (form) => {
      form.setFieldValue('fifty', null);
      form.setFieldValue(
        'options',
        form.state.values.options.map((o) => ({ ...o, struck: false })),
      );
    },
    Fields: FiftyFields,
  },
  explanation: {
    // A poll explains nothing: it has no right answer.
    present: (v, caps) => caps.graded && v.answerExplanation.trim() !== '',
    remove: (form) => form.setFieldValue('answerExplanation', ''),
    opensEmpty: true,
    content: true,
    Fields: ExplanationFields,
  },
};

/** A kind's editor, by its name. */
export function questionElementEditor(kind: string): QuestionElementEditor | undefined {
  return (QUESTION_ELEMENT_EDITORS as Record<string, QuestionElementEditor | undefined>)[kind];
}

/** The kinds the question carries, its own media apart. */
export function carriedKinds(v: FormValues): ElementKindName[] {
  const caps = capsOf(v);
  return (Object.keys(QUESTION_ELEMENT_EDITORS) as ElementKindName[]).filter((kind) =>
    QUESTION_ELEMENT_EDITORS[kind]!.present(v, caps),
  );
}
