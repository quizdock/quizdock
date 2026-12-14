import {
  layoutSlots,
  MEDIA_POSITION_DEFAULT,
  MEDIA_POSITIONS,
  type MediaPosition,
  type StepZones,
} from '@quiz-dock/contracts';
import { LayoutTemplate } from 'lucide-react';
import { type ReactNode, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Modal } from '@/components/ui/modal';
import { QuestionTypeIcon, questionTypeColor } from '@/lib/question-type-icon';
import { cn } from '@/lib/utils';
import { capsOf } from '@/steps/step-caps';
import { type QType, TYPES } from './question-form-model';
import { SLIDE_LAYOUTS, type SlideLayoutId } from './slide-layouts';
import { SlideSketch } from './slide-layouts-modal';
import { setZone, type ZoneRef, zoneValue } from './slide-zones';
import { useZoneNames } from './slide-zones-editor';
import { LayoutSketch } from './step-timeline-editing';

/** What a new step starts with: its kind and type, its layout, what was typed for it. */
export type StepPreset =
  | {
      kind: 'question';
      type: QType;
      mediaPosition: MediaPosition;
      prompt: string;
      answerExplanation: string;
    }
  | { kind: 'slide'; layout: SlideLayoutId; zones: StepZones };

type Picked = QType | 'slide';

/** A new slide's first arrangement, as the slide form starts one. */
const SLIDE_LAYOUT_DEFAULT: SlideLayoutId = 'title';

/** The arrangements a new slide can start with: those that place the media come after. */
const ARRANGEMENTS = SLIDE_LAYOUTS.filter((l) => l.scope === 'empty');

/** The zones of an arrangement, in its order: its own, then each column's. */
function zonesOf(layout: SlideLayoutId): ZoneRef[] {
  const slots = layoutSlots(layout);
  if (!slots) return [];
  return [
    ...slots.zones.map((zone): ZoneRef => ({ zone })),
    ...slots.columns.flatMap((zones, column) => zones.map((zone): ZoneRef => ({ zone, column }))),
  ];
}

/** One section of the modal: its number, its name, what it holds. */
function Section({
  n,
  legend,
  children,
}: {
  /** Its place among the modal's sections; none when it is the only one. */
  n?: number;
  legend: string;
  children: ReactNode;
}) {
  return (
    <section className="flex flex-col gap-2">
      <h3 className="text-muted-foreground text-xs font-semibold">
        {n === undefined ? legend : `${n} · ${legend}`}
      </h3>
      {children}
    </section>
  );
}

/**
 * The step's type, then its layout, then its first words: one modal to add a step
 * (any question type or a slide), whose form then opens with everything it has. The
 * same modal changes a question's type (`current`): the types alone, its own marked;
 * what the change does to the answers is the form's.
 */
export function StepTypeModal({ open, ...props }: { open: boolean } & StepTypeProps) {
  // Mounted while shown: each opening starts afresh, and no field stays in the page.
  return open ? <StepTypeDialog {...props} /> : null;
}

interface StepTypeProps {
  /** A question's type, to change: the modal offers the question types only. */
  current?: QType;
  onCreate?: (preset: StepPreset) => void;
  onChangeType?: (type: QType) => void;
  onClose: () => void;
}

function StepTypeDialog({ current, onCreate, onChangeType, onClose }: StepTypeProps) {
  const { t } = useTranslation(['editor', 'common']);
  const names = useZoneNames();
  const changing = current !== undefined;
  const [picked, setPicked] = useState<Picked>(current ?? 'single_choice');
  const [position, setPosition] = useState<MediaPosition>(MEDIA_POSITION_DEFAULT);
  const [layout, setLayout] = useState<SlideLayoutId>(SLIDE_LAYOUT_DEFAULT);
  const [prompt, setPrompt] = useState('');
  const [explanation, setExplanation] = useState('');
  const [zones, setZones] = useState<StepZones>({});

  const isSlide = picked === 'slide';
  const choices: Picked[] = changing ? [...TYPES] : [...TYPES, 'slide'];
  // An image choice's answers take the screen: it has no media of its own to place.
  const noMediaZone = !isSlide && capsOf({ type: picked }).mediaOptions;
  const refs = isSlide ? zonesOf(layout) : [];
  // The welcome's words are the lobby's, filled in by the form.
  const slideTexts = layout === 'welcome' ? [] : refs;

  const apply = () => {
    if (changing) {
      if (picked !== 'slide') onChangeType?.(picked);
      return;
    }
    onCreate?.(
      picked === 'slide'
        ? {
            kind: 'slide',
            layout,
            // Only what was written, as the layout keeps it.
            zones: refs.reduce<StepZones>((z, ref) => {
              const value = zoneValue(zones, ref).trim();
              return value ? setZone(z, ref, value) : z;
            }, {}),
          }
        : {
            kind: 'question',
            type: picked,
            mediaPosition: noMediaZone ? MEDIA_POSITION_DEFAULT : position,
            prompt: prompt.trim(),
            answerExplanation: explanation.trim(),
          },
    );
  };

  const cardClass = (on: boolean) =>
    cn(
      'hover:bg-accent focus-visible:ring-ring flex items-center gap-2 rounded-md border p-2 text-left text-xs font-medium leading-tight focus-visible:ring-2 focus-visible:outline-none',
      on && 'border-primary ring-primary bg-accent/60 ring-1',
    );
  const sketchClass = (on: boolean) =>
    cn(
      'hover:bg-accent focus-visible:ring-ring flex flex-col items-center gap-1.5 rounded-md border p-2 text-center text-xs leading-tight focus-visible:ring-2 focus-visible:outline-none',
      on && 'border-primary ring-primary ring-1',
    );

  return (
    <Modal
      onClose={onClose}
      aria-label={changing ? t('stepModal.changeTitle') : t('stepModal.add')}
      className="max-w-3xl"
    >
      <div className="flex max-h-[85vh] flex-col">
        <h2 className="px-4 pt-4 pb-3 text-sm font-semibold">
          {changing ? t('stepModal.changeTitle') : t('stepModal.add')}
        </h2>
        <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-4 pb-4">
          <Section n={changing ? undefined : 1} legend={t('questionForm.typeLabel')}>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 md:grid-cols-5">
              {choices.map((c) => (
                <button
                  key={c}
                  type="button"
                  aria-pressed={c === picked}
                  aria-current={c === current || undefined}
                  onClick={() => setPicked(c)}
                  className={cardClass(c === picked)}
                >
                  {c === 'slide' ? (
                    <span className="bg-muted text-muted-foreground grid size-7 shrink-0 place-items-center rounded-md">
                      <LayoutTemplate className="size-4" aria-hidden />
                    </span>
                  ) : (
                    <span
                      className="grid size-7 shrink-0 place-items-center rounded-md"
                      style={{
                        color: questionTypeColor(c),
                        background: `color-mix(in oklab, ${questionTypeColor(c)} 14%, transparent)`,
                      }}
                    >
                      <QuestionTypeIcon type={c} className="size-4" aria-hidden />
                    </span>
                  )}
                  <span className={cn(c === current && 'font-semibold')}>
                    {c === 'slide' ? t('slides.kind') : t(`questionType.${c}`)}
                  </span>
                </button>
              ))}
            </div>
            <p className="text-muted-foreground min-h-[2.5em] text-xs leading-snug">
              {isSlide ? t('stepModal.slideHelp') : t(`questionTypeHelp.${picked}`)}
            </p>
          </Section>

          {changing ? null : (
            <>
              <Section n={2} legend={t('timeline.layout')}>
                {isSlide ? (
                  <div className="grid grid-cols-3 gap-2 sm:grid-cols-5 md:grid-cols-8">
                    {ARRANGEMENTS.map((l) => (
                      <button
                        key={l.id}
                        type="button"
                        aria-pressed={l.id === layout}
                        onClick={() => setLayout(l.id)}
                        className={sketchClass(l.id === layout)}
                      >
                        <SlideSketch parts={l.sketch} />
                        {t(`slideLayouts.layout.${l.id}`)}
                      </button>
                    ))}
                  </div>
                ) : noMediaZone ? null : (
                  <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
                    {MEDIA_POSITIONS.map((p) => (
                      <button
                        key={p}
                        type="button"
                        aria-pressed={p === position}
                        onClick={() => setPosition(p)}
                        className={sketchClass(p === position)}
                      >
                        <LayoutSketch layout={p} />
                        {t(`questionForm.mediaPosition.${p}`)}
                      </button>
                    ))}
                  </div>
                )}
                <p className="text-muted-foreground text-xs leading-snug" aria-live="polite">
                  {isSlide
                    ? t(`slideLayouts.description.${layout}`)
                    : noMediaZone
                      ? t('timeline.refused.imageChoice')
                      : t(`timeline.layoutDescription.${position}`)}
                </p>
              </Section>

              <Section n={3} legend={t('stepModal.textLegend')}>
                {isSlide && slideTexts.length === 0 ? (
                  <p className="text-muted-foreground text-xs">{t('stepModal.noText')}</p>
                ) : (
                  <div className="grid gap-3 sm:grid-cols-2">
                    {isSlide ? (
                      slideTexts.map((ref) => (
                        <label
                          key={`${ref.column ?? ''}${ref.zone}`}
                          className="flex flex-col gap-1.5 text-sm font-medium"
                        >
                          {names.name(ref)}
                          <Input
                            value={zoneValue(zones, ref)}
                            onChange={(e) => setZones((z) => setZone(z, ref, e.target.value))}
                          />
                        </label>
                      ))
                    ) : (
                      <>
                        <label className="flex flex-col gap-1.5 text-sm font-medium">
                          {t('questionForm.promptLabel')}
                          <Input
                            value={prompt}
                            placeholder={t('questionForm.promptPlaceholder')}
                            onChange={(e) => setPrompt(e.target.value)}
                          />
                        </label>
                        <label className="flex flex-col gap-1.5 text-sm font-medium">
                          {t('timeline.choice.explanation')}
                          <Input
                            value={explanation}
                            placeholder={t('timeline.choice.explanationHint')}
                            onChange={(e) => setExplanation(e.target.value)}
                          />
                        </label>
                      </>
                    )}
                  </div>
                )}
              </Section>
            </>
          )}
        </div>
        <div className="flex justify-end gap-2 border-t px-4 py-3">
          <Button type="button" variant="outline" size="sm" onClick={onClose}>
            {t('common:cancel')}
          </Button>
          <Button type="button" size="sm" disabled={changing && picked === current} onClick={apply}>
            {changing ? t('timeline.layoutApply') : t('stepModal.create')}
          </Button>
        </div>
      </div>
    </Modal>
  );
}
