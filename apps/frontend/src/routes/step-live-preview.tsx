import type { ThemeValues } from '@quiz-dock/contracts';
import { ChevronRight, Monitor, Pin, PinOff, Smartphone } from 'lucide-react';
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/button';
import { Segmented } from '@/components/ui/segmented';
import { Tooltip } from '@/components/ui/tooltip';
import { type MediaResolver, useMediaUrl } from '@/lib/media-url';
import { useQuizTheme } from '@/lib/quiz-theme';
import { useSessionState } from '@/lib/use-session-state';
import { cn } from '@/lib/utils';
import { type EditTarget, editTargetAt } from '../game/editable';
import type { GameView } from '../game/use-game-session';
import { RoomScreen } from './quiz-steps-preview';
import type { PreviewStep } from './step-view';

/** What a step's preview is drawn from: the moment it stands on, and how the room resolves. */
export interface PreviewContext {
  /** A question's moment; null for a slide. */
  step: PreviewStep | null;
  url: MediaResolver;
  theme: ThemeValues | null;
}

/**
 * A step as the room will see it, while it is being written (SPECIFICATIONS-STEP-EDITOR):
 * the real projection or phone, folded until asked for, pinnable at the top while the
 * form scrolls — the same for a question and a slide. `viewOf` builds the step's view;
 * `steps`, a question's moments, offers to stand it on one of them.
 */
export function StepLivePreview({
  viewOf,
  steps,
  deps,
  onEdit,
}: {
  viewOf: (context: PreviewContext) => GameView;
  /** A question's moments, in order; none for a slide. */
  steps?: PreviewStep[];
  /** What the view is built from: it is built again only when they change. */
  deps: unknown[];
  /** A part of the screen clicked: the form goes to the field that writes it. */
  onEdit?: (target: EditTarget) => void;
}) {
  const { t } = useTranslation('editor');
  const url = useMediaUrl();
  const [device, setDevice] = useState<'projection' | 'phone'>('projection');
  const [chosen, setChosen] = useState<PreviewStep>('answers');
  // The part last clicked stays outlined: the field being written is seen on the screen too.
  const [selected, setSelected] = useState<EditTarget | null>(null);
  const screen = useRef<HTMLDivElement>(null);
  // The screen is drawn again as the form changes: the outline is put back on each drawing.
  useEffect(() => {
    const root = screen.current;
    if (!root) return;
    for (const el of root.querySelectorAll('[data-edit-selected]')) {
      el.removeAttribute('data-edit-selected');
    }
    if (!selected) return;
    for (const el of root.querySelectorAll(`[data-edit]`)) {
      if (el.getAttribute('data-edit') === selected) el.setAttribute('data-edit-selected', '');
    }
  });
  // Open and pinned at first. Pinned, it stays at the top while the form scrolls, from one step to the next.
  const [pinned, setPinned] = useSessionState(
    'editor:preview-pinned',
    true,
    (v): v is boolean => typeof v === 'boolean',
  );
  // Open at first; opened or folded, it stays so from one step to the next (this tab).
  const [open, setOpen] = useSessionState(
    'editor:preview-open',
    true,
    (v): v is boolean => typeof v === 'boolean',
  );
  const panelId = useId();
  // In the quiz's theme, as the room will see it.
  const theme = useQuizTheme();
  // A moment the question no longer has (its hint taken away): the one after its reading.
  const step = steps ? (steps.includes(chosen) ? chosen : steps[1]) : null;
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const view = useMemo(() => viewOf({ step, url, theme }), [...deps, step, url, theme]);
  // Its tools on its title's line: one line less over the screen. Not a Disclosure: a
  // <summary> cannot hold controls of its own.
  return (
    <section
      className={cn('rounded-lg border', pinned && 'bg-background sticky top-0 z-20 shadow-md')}
    >
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 py-1 pr-1 pl-3">
        <button
          type="button"
          aria-expanded={open}
          aria-controls={panelId}
          onClick={() => setOpen(!open)}
          className="flex items-center gap-2 py-1 text-sm font-medium"
        >
          <ChevronRight
            className={cn(
              'text-muted-foreground size-4 shrink-0 transition-transform',
              open && 'rotate-90',
            )}
          />
          {t('preview.title')}
        </button>
        <Segmented
          size="sm"
          label={t('preview.device')}
          value={device}
          onChange={setDevice}
          options={[
            { value: 'projection', label: t('preview.projection'), icon: Monitor },
            { value: 'phone', label: t('preview.phone'), icon: Smartphone },
          ]}
        />
        {steps && step ? (
          <Segmented
            size="sm"
            label={t('preview.moment')}
            value={step}
            onChange={setChosen}
            options={steps.map((s) => ({ value: s, label: t(`preview.moments.${s}`) }))}
          />
        ) : null}
        <div className="ml-auto">
          <Tooltip label={pinned ? t('preview.unpin') : t('preview.pin')}>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="px-2"
              aria-label={pinned ? t('preview.unpin') : t('preview.pin')}
              aria-pressed={pinned}
              onClick={() => setPinned(!pinned)}
            >
              {pinned ? <PinOff /> : <Pin />}
            </Button>
          </Tooltip>
        </div>
      </div>
      {open ? (
        <div id={panelId} className="border-t p-3">
          {/* Pinned, it leaves the form most of the screen. */}
          {/* What the screen shows is what the form writes: each part, clicked, goes to its field. */}
          <div
            ref={screen}
            className={cn(
              pinned && 'mx-auto w-full max-w-[calc(40dvh*16/9)]',
              onEdit && [
                '[&_[data-edit]]:cursor-pointer',
                // Under the pointer, only the innermost part: the background holds the others.
                '[&_[data-edit]:hover:not(:has([data-edit]:hover))]:outline-primary/60 [&_[data-edit]:hover:not(:has([data-edit]:hover))]:outline-2 [&_[data-edit]:hover:not(:has([data-edit]:hover))]:outline-offset-2 [&_[data-edit]:hover:not(:has([data-edit]:hover))]:outline-dashed',
                // The part selected: its own dashed border, plainer, kept under the pointer too.
                '[&_[data-edit-selected]]:outline-primary! [&_[data-edit-selected]]:outline-[3px]! [&_[data-edit-selected]]:outline-offset-[3px] [&_[data-edit-selected]]:outline-dashed!',
                // The background fills the screen: its border inside, or the frame would hide it.
                "[&_[data-edit='background']]:-outline-offset-[6px]!",
              ],
            )}
            onClickCapture={
              onEdit
                ? (e) => {
                    const target = editTargetAt(e.target, e.currentTarget);
                    if (!target) return;
                    e.preventDefault();
                    e.stopPropagation();
                    setSelected(target);
                    onEdit(target);
                  }
                : undefined
            }
          >
            <RoomScreen view={view} device={device} />
          </div>
        </div>
      ) : null}
    </section>
  );
}
