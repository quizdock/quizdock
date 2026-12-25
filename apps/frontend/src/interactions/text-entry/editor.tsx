import { ACCEPTED_ANSWERS_MAX, type Capabilities } from '@quiz-dock/contracts';
import { useStore } from '@tanstack/react-form';
import { Plus, Trash2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/button';
import { FieldMessage } from '@/components/ui/field-message';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { type FieldIssue, issuesFor } from '@/lib/question-issues';
import type { QuestionFormApi } from '../../routes/question-form-model';
import type { InteractionEditor } from '../editor';
import { SECTION_LEGEND } from '../option-rows';

/** The typed answers a text input accepts. */
function AcceptedAnswersSection({ form, issues }: { form: QuestionFormApi; issues: FieldIssue[] }) {
  const { t } = useTranslation(['editor', 'common']);
  const answers = useStore(form.store, (s) => s.values.acceptedAnswers);
  return (
    <fieldset id="qf-acceptedAnswers" className="flex flex-col gap-2">
      <legend className={SECTION_LEGEND}>
        {t('questionForm.acceptedAnswersLegend')}{' '}
        <span className="tabular-nums">
          {answers.length}/{ACCEPTED_ANSWERS_MAX}
        </span>
      </legend>
      {answers.map((a, i) => (
        <div key={i} className="flex items-center gap-2">
          <Input
            aria-label={t('questionForm.answerAriaLabel', {
              index: i + 1,
            })}
            value={a.text}
            onChange={(e) =>
              form.setFieldValue(
                'acceptedAnswers',
                answers.map((x, idx) => (idx === i ? { text: e.target.value } : x)),
              )
            }
          />
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="text-muted-foreground hover:text-destructive"
            aria-label={t('questionForm.removeAnswer', { index: i + 1 })}
            onClick={() =>
              form.setFieldValue(
                'acceptedAnswers',
                answers.filter((_, idx) => idx !== i),
              )
            }
          >
            <Trash2 className="size-4" />
          </Button>
        </div>
      ))}
      <FieldMessage issues={issues} />
      <Button
        type="button"
        variant="ghost"
        size="sm"
        className="self-start"
        disabled={answers.length >= ACCEPTED_ANSWERS_MAX}
        onClick={() => form.setFieldValue('acceptedAnswers', [...answers, { text: '' }])}
      >
        <Plus className="size-4" />
        {answers.length >= ACCEPTED_ANSWERS_MAX
          ? t('questionForm.addAnswerMax', { max: ACCEPTED_ANSWERS_MAX })
          : t('questionForm.addAnswer')}
      </Button>
    </fieldset>
  );
}

/** A numeric answer: its target and its tolerance. */
function NumericSection({ form, issues }: { form: QuestionFormApi; issues: FieldIssue[] }) {
  const { t } = useTranslation(['editor', 'common']);
  return (
    <fieldset className="flex flex-col gap-2">
      <legend className={SECTION_LEGEND}>{t('questionForm.numericLegend')}</legend>
      <div className="flex flex-wrap gap-4">
        <form.Field name="numericValue">
          {(field) => (
            <div id="qf-numericValue" className="flex flex-col gap-1.5">
              <Label>
                {t('questionForm.numericValueLabel')}
                {/* Any number, decimals included. */}
                <Input
                  type="number"
                  step="any"
                  className="w-32"
                  value={field.state.value ?? ''}
                  onChange={(e) =>
                    field.handleChange(e.target.value === '' ? null : Number(e.target.value))
                  }
                />
              </Label>
              <FieldMessage issues={issuesFor(issues, 'numericValue')} />
            </div>
          )}
        </form.Field>
        <form.Field name="numericTolerance">
          {(field) => (
            <div id="qf-numericTolerance" className="flex flex-col gap-1.5">
              <Label>
                {t('questionForm.numericToleranceLabel')}
                <Input
                  type="number"
                  step="any"
                  min={0}
                  className="w-32"
                  value={field.state.value ?? ''}
                  onChange={(e) =>
                    field.handleChange(e.target.value === '' ? null : Number(e.target.value))
                  }
                  // A tolerance below 0 means none: 0.
                  onBlur={() => {
                    if ((field.state.value ?? 0) < 0) field.handleChange(0);
                  }}
                />
              </Label>
              <FieldMessage issues={issuesFor(issues, 'numericTolerance')} />
            </div>
          )}
        </form.Field>
      </div>
      <p className="text-muted-foreground text-xs">{t('questionForm.decimalsAllowed')}</p>
    </fieldset>
  );
}

/** A typed answer, by what is typed. */
const TYPED: Record<string, InteractionEditor> = {
  string: {
    payload: (v) => ({
      acceptedAnswers: v.acceptedAnswers
        .filter((a) => a.text.trim())
        .map((a) => ({ text: a.text })),
    }),
    Fields: ({ form, issues }) => (
      <AcceptedAnswersSection form={form} issues={issuesFor(issues, 'acceptedAnswers')} />
    ),
    // It starts with one line to fill.
    starts: (form) => {
      if (form.state.values.acceptedAnswers.length === 0) {
        form.setFieldValue('acceptedAnswers', [{ text: '' }]);
      }
    },
  },
  float: {
    payload: (v) => ({
      numericValue: v.numericValue ?? undefined,
      numericTolerance: v.numericTolerance == null ? undefined : Math.max(0, v.numericTolerance),
    }),
    Fields: NumericSection,
  },
};
const typedOf = (caps: Capabilities): InteractionEditor | undefined => TYPED[caps.baseType ?? ''];

/** A typed answer: the texts accepted, or a number and its tolerance. */
export const textEntry: InteractionEditor = {
  payload: (v, caps, struck) => typedOf(caps)?.payload(v, caps, struck) ?? {},
  Fields: (props) => {
    const typed = typedOf(props.caps);
    return typed ? <typed.Fields {...props} /> : null;
  },
  starts: (form, caps) => typedOf(caps)?.starts?.(form, caps),
};
