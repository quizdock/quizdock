import type { ThemeValues } from '@quiz-dock/contracts';
import { PANE, PANE_HEAD, PANE_TITLE } from '@/components/ui/pane';
import { ChevronRight, Monitor, Pin, PinOff, Smartphone } from 'lucide-react';
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/button';
import { Segmented } from '@/components/ui/segmented';
import { Tooltip } from '@/components/ui/tooltip';
import { type MediaResolver, useMediaUrl } from '@/lib/media-url';
import { useQuizTheme } from '@/lib/quiz-theme';
import { useMediaQuery } from '@/lib/use-media-query';
import { useSessionState } from '@/lib/use-session-state';
import { cn } from '@/lib/utils';
import { type EditTarget, editTargetAt } from '../game/editable';
import type { GameView } from '../game/use-game-session';
import { RoomScreen } from './quiz-steps-preview';
import { useStepLayout } from './step-layout';
import type { PreviewStep } from './step-view';

/**
 * In columns on a laptop, the head has no room for the moments beside the tools: they
 * take a second line, across it, and no tool is cut. The screen gives that line's height
 * back, for the timeline under it to stay whole.
 */
const NARROW = {
  moments:
    '@max-[48rem]/preview:order-last @max-[48rem]/preview:basis-full @max-[48rem]/preview:*:flex-1 @max-[48rem]/preview:*:justify-center',
  screen: '@max-[48rem]/preview:max-w-[calc((100dvh-22.5rem)*16/9)]',
};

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
  writing = null,
  moment,
  onMoment,
}: {
  viewOf: (context: PreviewContext) => GameView;
  /** A question's moments, in order; none for a slide. */
  steps?: PreviewStep[];
  /** What the view is built from: it is built again only when they change. */
  deps: unknown[];
  /** A part of the screen clicked: the form goes to the field that writes it. */
  onEdit?: (target: EditTarget) => void;
  /** The part being written, from here or from the form: outlined. */
  writing?: EditTarget | null;
  /** The moment shown, when the form holds it (its timeline's playhead stands on it too). */
  moment?: PreviewStep;
  onMoment?: (moment: PreviewStep) => void;
}) {
  const { t } = useTranslation('editor');
  const url = useMediaUrl();
  const [device, setDevice] = useState<'projection' | 'phone'>('projection');
  const [own, setOwn] = useState<PreviewStep>('answers');
  const chosen = moment ?? own;
  const setChosen = onMoment ?? setOwn;
  const screen = useRef<HTMLDivElement>(null);
  // In columns, it is held in sight by its column: nothing to pin.
  const { columns, setTools } = useStepLayout();
  // The screen is drawn again as the form changes: the outline is put back on each drawing.
  useEffect(() => {
    const root = screen.current;
    if (!root) return;
    for (const el of root.querySelectorAll('[data-edit-selected]')) {
      el.removeAttribute('data-edit-selected');
    }
    if (!writing) return;
    for (const el of root.querySelectorAll(`[data-edit]`)) {
      if (el.getAttribute('data-edit') === writing) el.setAttribute('data-edit-selected', '');
    }
  });
  // Open and pinned at first, but on a phone: pinned there, it leaves the form no room. Pinned,
  // it stays at the top while the form scrolls, from one step to the next.
  const roomToPin = useMediaQuery('(min-width: 48rem)');
  const [pinned, setPinned] = useSessionState(
    'editor:preview-pinned',
    roomToPin,
    (v): v is boolean => typeof v === 'boolean',
  );
  // Open at first; opened or folded, it stays so from one step to the next (this tab).
  const [kept, setOpen] = useSessionState(
    'editor:preview-open',
    true,
    (v): v is boolean => typeof v === 'boolean',
  );
  const panelId = useId();
  // In columns it is the middle's: always open.
  const open = columns || kept;
  // In the quiz's theme, as the room will see it.
  const theme = useQuizTheme();
  // A moment the question no longer has (its hint taken away): the one after its reading.
  const step = steps ? (steps.includes(chosen) ? chosen : steps[1]) : null;
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const view = useMemo(() => viewOf({ step, url, theme }), [...deps, step, url, theme]);
  // The part being written, not on the moment shown: the preview goes to the one that shows it.
  useEffect(() => {
    const root = screen.current;
    if (!writing || !steps || !root) return;
    if (
      [...root.querySelectorAll('[data-edit]')].some(
        (el) => el.getAttribute('data-edit') === writing,
      )
    ) {
      return;
    }
    const shows = momentShowing(writing);
    if (shows && steps.includes(shows)) setChosen(shows);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- on a new part only
  }, [writing]);
  // Its tools on its title's line: one line less over the screen. Not a Disclosure: a
  // <summary> cannot hold controls of its own.
  return (
    <section
      className={cn(
        columns ? cn(PANE, '@container/preview') : 'rounded-lg border',
        pinned && !columns && 'bg-background sticky top-0 z-20 shadow-md',
      )}
    >
      <div
        className={
          columns
            ? // On a laptop, the moments take a line of their own: the tools stay whole.
              cn(PANE_HEAD, 'h-auto min-h-11 flex-wrap gap-x-4 gap-y-1.5 py-1.5')
            : 'flex flex-wrap items-center gap-x-4 gap-y-2 py-1 pr-1 pl-3'
        }
      >
        {columns ? (
          <span className={PANE_TITLE}>{t('preview.title')}</span>
        ) : (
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
        )}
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
            className={cn('whitespace-nowrap', columns && NARROW.moments)}
            options={steps.map((s) => ({ value: s, label: t(`preview.moments.${s}`) }))}
          />
        ) : null}
        {/* In columns, the timeline's Add stands here, on the right. */}
        {columns ? <div ref={setTools} className="ml-auto flex items-center gap-1" /> : null}
        <div className={cn('ml-auto', columns && 'hidden')}>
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
        <div id={panelId} className={cn('p-3', !columns && 'border-t')}>
          {/* Pinned, it leaves the form most of the screen. */}
          {/* What the screen shows is what the form writes: each part, clicked, goes to its field. */}
          <div
            ref={screen}
            className={cn(
              // In columns, as large as the screen's height leaves it beside the timeline.
              columns
                ? cn('mx-auto w-full max-w-[calc((100dvh-20.5rem)*16/9)]', NARROW.screen)
                : pinned && 'mx-auto w-full max-w-[calc(40dvh*16/9)]',
              // Its parts outlined under the pointer and when selected (index.css).
              onEdit && 'edit-preview',
            )}
            onClickCapture={
              onEdit
                ? (e) => {
                    const target = editTargetAt(e.target, e.currentTarget);
                    if (!target) return;
                    e.preventDefault();
                    e.stopPropagation();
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

/**
 * The moment of a question that shows a part: the explanation its answer, the hint and
 * the 50:50 their own, the rest its answers.
 */
function momentShowing(target: EditTarget): PreviewStep | null {
  if (target === 'explanation') return 'answer';
  if (target === 'hint' || target === 'fifty') return target;
  if (target === 'prompt' || target === 'answer' || target.startsWith('option:')) return 'answers';
  return null;
}
