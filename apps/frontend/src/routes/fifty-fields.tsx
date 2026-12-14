import { type QuestionFifty } from '@quiz-dock/contracts';
import { useStore } from '@tanstack/react-form';
import { Check } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { ShapeIcon } from '@/components/shape-icon';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { StrikeToggle } from '@/components/ui/strike-toggle';
import { COLOR_BG, OPTION_BG_FALLBACK } from '@/lib/option-style';
import { cn } from '@/lib/utils';
import type { QuestionFormApi } from './question-form-model';

/**
 * A question's 50:50 (SPECIFICATIONS-HINTS): the wrong answers it strikes, which the author
 * picks and changes at will; when it comes after the answers open, and the share of the
 * question's points an answer given after it loses. A right answer is never struck, and
 * one wrong answer always stays.
 */
export function FiftyFields({
  form,
  timeLimitS,
}: {
  form: QuestionFormApi;
  /** It comes before the answers close. */
  timeLimitS: number;
}) {
  const { t } = useTranslation('editor');
  const options = useStore(form.store, (s) => s.values.options);
  const wrong = options.filter((o) => !o.isCorrect).length;
  const struck = options.filter((o) => o.struck && !o.isCorrect).length;
  const strike = (index: number, on: boolean) =>
    form.setFieldValue(
      'options',
      options.map((o, i) => (i === index ? { ...o, struck: on } : o)),
    );
  return (
    <form.Field name="fifty">
      {(field) => {
        const fifty = field.state.value;
        if (!fifty) return null;
        const set = (patch: Partial<QuestionFifty>) => field.handleChange({ ...fifty, ...patch });
        const bounded = (raw: string, max: number) =>
          Math.min(max, Math.max(0, Math.round(Number(raw) || 0)));
        return (
          <div className="flex flex-col gap-3">
            <fieldset className="flex flex-col gap-1.5">
              <legend className="mb-1.5 text-sm font-medium">{t('timeline.fifty.answers')}</legend>
              {options.map((o, i) => {
                // The last wrong answer left stays: never every one struck.
                const last = !o.isCorrect && !o.struck && struck >= wrong - 1;
                return (
                  <div
                    key={o.key}
                    className="border-input flex min-h-11 items-center gap-2.5 rounded-md border px-3 py-1.5 text-sm"
                  >
                    <span
                      aria-hidden
                      className={cn(
                        'flex size-6 shrink-0 items-center justify-center rounded-md text-sm text-white',
                        COLOR_BG[o.color] ?? OPTION_BG_FALLBACK,
                      )}
                    >
                      <ShapeIcon shape={o.shape} slot={o.color} index={i} />
                    </span>
                    <span
                      className={cn(
                        'min-w-0 flex-1 truncate',
                        o.struck && !o.isCorrect && 'text-muted-foreground line-through',
                      )}
                    >
                      {o.text.trim() || o.alt.trim() || t('timeline.fifty.answer', { n: i + 1 })}
                    </span>
                    {o.isCorrect ? (
                      // Said, never toggled here: a right answer is not struck.
                      <span className="border-success bg-success/15 inline-flex shrink-0 items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-semibold whitespace-nowrap">
                        <Check className="text-success-text size-3.5" aria-hidden />
                        {t('questionForm.correct')}
                      </span>
                    ) : (
                      <StrikeToggle
                        checked={o.struck}
                        label={o.struck ? t('timeline.fifty.struck') : t('timeline.fifty.strike')}
                        disabled={last}
                        reason={t('timeline.fifty.stays')}
                        onChange={(on) => strike(i, on)}
                      />
                    )}
                  </div>
                );
              })}
            </fieldset>
            <p className="text-muted-foreground -mt-1 text-xs">
              {t('timeline.fifty.count', { count: struck, wrong })}
            </p>
            <div className="grid grid-cols-2 gap-3 @xl:grid-cols-4">
              <Label>
                {t('timeline.hint.afterS')}
                <Input
                  type="number"
                  min={0}
                  max={timeLimitS - 1}
                  value={fifty.afterS}
                  onChange={(e) => set({ afterS: bounded(e.target.value, timeLimitS - 1) })}
                />
              </Label>
              <Label>
                {t('timeline.hint.penalty')}
                <Input
                  type="number"
                  min={0}
                  max={100}
                  value={fifty.penaltyPct}
                  onChange={(e) => set({ penaltyPct: bounded(e.target.value, 100) })}
                />
              </Label>
            </div>
            <p className="text-muted-foreground text-xs">
              {t('timeline.fifty.rule', { penalty: fifty.penaltyPct })}
            </p>
          </div>
        );
      }}
    </form.Field>
  );
}
