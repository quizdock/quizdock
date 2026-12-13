import {
  type ElementKindName,
  MEDIA_POSITIONS,
  mediaPositionRefusal,
  stepFacts,
} from '@quiz-dock/contracts';
import { useStore } from '@tanstack/react-form';
import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/button';
import { carriedKinds } from './question-element-editors';
import type { QuestionFormApi } from './question-form-model';
import { LayoutModal, LayoutSketch } from './step-timeline-editing';

/** What the rules read of the question (SPECIFICATIONS-STEP-MODEL §6): its elements, its options. */
export function useQuestionFacts(form: QuestionFormApi) {
  const type = useStore(form.store, (s) => s.values.type);
  const media = useStore(form.store, (s) => s.values.media);
  const carriedKey = useStore(form.store, (s) => carriedKinds(s.values).join(' '));
  const wrongOptions = useStore(
    form.store,
    (s) => s.values.options.filter((o) => !o.isCorrect).length,
  );
  const carried = carriedKey.split(' ').filter(Boolean) as ElementKindName[];
  return stepFacts({
    step: 'question',
    type,
    elements: [media.visual?.kind, media.audio && 'audio', ...carried],
    wrongOptions,
  });
}

/**
 * The question's layout: where its media sits against its text, a property of its own
 * beside its type. Changed in the layouts' modal; refused, it says why.
 */
export function QuestionLayoutField({ form }: { form: QuestionFormApi }) {
  const { t } = useTranslation('editor');
  const facts = useQuestionFacts(form);
  const position = useStore(form.store, (s) => s.values.mediaPosition);
  const [open, setOpen] = useState(false);
  // Named by its words and the field's: “Change… Layout”, not the type's “Change…”.
  const buttonId = useId();
  const code = mediaPositionRefusal(facts);
  const refused = code ? t(`timeline.${code}` as 'timeline.layoutNeedsVisual') : null;
  return (
    <div className="flex flex-col gap-1.5">
      <span id="qf-mediaPosition" className="text-[1em] leading-none font-medium">
        {t('timeline.layout')}
      </span>
      <div className="flex items-center gap-2">
        <span
          aria-labelledby="qf-mediaPosition"
          className="border-input flex min-w-0 flex-1 items-center gap-3 rounded-md border p-1.5 pr-3"
        >
          <span className="w-16 shrink-0">
            <LayoutSketch layout={position} />
          </span>
          <span className="flex min-w-0 flex-col">
            <span className="truncate text-sm">{t(`questionForm.mediaPosition.${position}`)}</span>
            {refused ? <span className="text-muted-foreground text-xs">{refused}</span> : null}
          </span>
        </span>
        <Button
          id={buttonId}
          aria-labelledby={`${buttonId} qf-mediaPosition`}
          type="button"
          variant="outline"
          disabled={refused !== null}
          onClick={() => setOpen(true)}
        >
          {t('stepModal.change')}
        </Button>
      </div>
      <LayoutModal
        open={open}
        value={position}
        choices={MEDIA_POSITIONS.map((p) => ({
          value: p,
          label: t(`questionForm.mediaPosition.${p}`),
          description: t(`timeline.layoutDescription.${p}`),
        }))}
        onApply={(p) => {
          form.setFieldValue('mediaPosition', p);
          setOpen(false);
        }}
        onClose={() => setOpen(false)}
      />
    </div>
  );
}
