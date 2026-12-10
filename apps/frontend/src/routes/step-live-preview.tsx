import type { ThemeValues } from '@quiz-dock/contracts';
import { ChevronRight, Monitor, Pin, PinOff, Smartphone } from 'lucide-react';
import { useId, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/button';
import { Segmented } from '@/components/ui/segmented';
import { Switch } from '@/components/ui/switch';
import { Tooltip } from '@/components/ui/tooltip';
import { type MediaResolver, useMediaUrl } from '@/lib/media-url';
import { useQuizTheme } from '@/lib/quiz-theme';
import { useSessionState } from '@/lib/use-session-state';
import { cn } from '@/lib/utils';
import type { GameView } from '../game/use-game-session';
import { RoomScreen } from './quiz-steps-preview';

/** What a step's preview is drawn from: whether the answer shows, and how the room resolves. */
export interface PreviewContext {
  reveal: boolean;
  url: MediaResolver;
  theme: ThemeValues | null;
}

/**
 * A step as the room will see it, while it is being written (SPECIFICATIONS-STEP-EDITOR):
 * the real projection or phone, folded until asked for, pinnable at the top while the
 * form scrolls — the same for a question and a slide. `viewOf` builds the step's view;
 * `canReveal` offers to show the right answer (a question).
 */
export function StepLivePreview({
  viewOf,
  canReveal,
  deps,
}: {
  viewOf: (context: PreviewContext) => GameView;
  canReveal: boolean;
  /** What the view is built from: it is built again only when they change. */
  deps: unknown[];
}) {
  const { t } = useTranslation('editor');
  const url = useMediaUrl();
  const [device, setDevice] = useState<'projection' | 'phone'>('projection');
  const [answer, setAnswer] = useState(false);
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
  const reveal = canReveal && answer;
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const view = useMemo(() => viewOf({ reveal, url, theme }), [...deps, reveal, url, theme]);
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
        {canReveal ? (
          <label className="flex items-center gap-2 text-sm">
            <Switch
              checked={answer}
              onCheckedChange={setAnswer}
              aria-label={t('preview.showAnswer')}
            />
            {t('preview.showAnswer')}
          </label>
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
          <div className={cn(pinned && 'mx-auto w-full max-w-[calc(40dvh*16/9)]')}>
            <RoomScreen view={view} device={device} />
          </div>
        </div>
      ) : null}
    </section>
  );
}
