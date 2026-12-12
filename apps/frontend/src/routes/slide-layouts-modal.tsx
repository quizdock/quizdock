import type { MediaPosition } from '@quiz-dock/contracts';
import { Check, Image as ImageIcon, LayoutTemplate } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/button';
import { Modal } from '@/components/ui/modal';
import { cn } from '@/lib/utils';
import {
  PLACE_LAYOUT,
  type PlaceLayoutId,
  SLIDE_LAYOUTS,
  type SketchPart,
  type SlideLayoutId,
} from './slide-layouts';

/** The places among the content: a layout that holds the media stands for the four. */
const IN_CONTENT: SlideLayoutId[] = ['mediaAbove', 'mediaBelow', 'mediaLeft', 'mediaRight'];

/**
 * The slide's ready-made layouts (SPECIFICATIONS-SLIDE-LAYOUTS), each drawn as the slide
 * it gives: those that arrange its content, then those that place its media. One is
 * picked, then applied; what applying does is the form's. A slide that stores its layout
 * (`current`) takes any of them at any time, its own marked; one written with blocks
 * only takes an arrangement while it is empty.
 */
export function SlideLayoutsButton({
  label,
  refused = false,
  current,
  aside,
  onApply,
}: {
  /** The button's words, when not the layouts' own. */
  label?: string;
  /** A slide written with blocks that has content: no arrangement for it. */
  refused?: boolean;
  /** The slide's layout and where its media sits; whether that layout holds the media. */
  current?: { layout: SlideLayoutId; place: MediaPosition; inLayout: boolean };
  /** What a layout would leave without a place, said before it is applied. */
  aside?: (id: SlideLayoutId) => string | null;
  onApply: (id: SlideLayoutId) => void;
}) {
  const { t } = useTranslation(['editor', 'common']);
  const [open, setOpen] = useState(false);
  const [picked, setPicked] = useState<SlideLayoutId | null>(null);
  const close = () => {
    setOpen(false);
    setPicked(null);
  };
  const inContent = !!current && current.place !== 'behind' && current.place !== 'alone';
  // A layout that holds the media puts it among its content itself: one place for that.
  const inLayout = (id: SlideLayoutId) => !!current?.inLayout && id === 'mediaBelow';
  const own = (id: SlideLayoutId) =>
    !!current &&
    (id === current.layout ||
      id === (current.inLayout && inContent ? 'mediaBelow' : PLACE_LAYOUT[current.place]));
  const name = (id: SlideLayoutId) =>
    inLayout(id) ? t('slideLayouts.layout.mediaInLayout') : t(`slideLayouts.layout.${id}`);
  const description = (id: SlideLayoutId) => {
    if (!current || !(Object.values(PLACE_LAYOUT) as SlideLayoutId[]).includes(id))
      return t(`slideLayouts.description.${id}`);
    return inLayout(id)
      ? t('slideLayouts.place.mediaInLayout')
      : t(`slideLayouts.place.${id as PlaceLayoutId}`);
  };
  const group = (scope: 'empty' | 'any') => (
    <div className="grid grid-cols-3 gap-2 sm:grid-cols-5">
      {SLIDE_LAYOUTS.filter(
        (l) =>
          l.scope === scope &&
          !(current?.inLayout && IN_CONTENT.includes(l.id) && l.id !== 'mediaBelow'),
      ).map((l) => {
        const off = scope === 'empty' && refused;
        return (
          <button
            key={l.id}
            type="button"
            aria-pressed={l.id === picked}
            aria-current={own(l.id) || undefined}
            disabled={off}
            title={off ? t('slideLayouts.emptyOnly') : undefined}
            onClick={() => setPicked(l.id)}
            className={cn(
              'hover:bg-accent focus-visible:ring-ring flex flex-col items-center gap-1.5 rounded-md border p-2 text-xs focus-visible:ring-2 focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-40',
              l.id === picked && 'border-primary ring-primary ring-1',
              own(l.id) && 'font-semibold',
            )}
          >
            <SlideSketch
              parts={
                inLayout(l.id)
                  ? (SLIDE_LAYOUTS.find((s) => s.id === current?.layout)?.sketch ?? l.sketch)
                  : l.sketch
              }
            />
            <span className="inline-flex items-center gap-1">
              {own(l.id) ? <Check className="size-3" aria-hidden /> : null}
              {name(l.id)}
            </span>
          </button>
        );
      })}
    </div>
  );
  const left = picked ? (aside?.(picked) ?? null) : null;
  return (
    <>
      <Button
        type="button"
        variant="outline"
        size="sm"
        className={cn('h-7 shrink-0 text-xs', label ? 'self-center' : 'self-start')}
        onClick={() => setOpen(true)}
      >
        <LayoutTemplate className="size-3.5" />
        {label ?? t('slideLayouts.button')}
      </Button>
      <Modal open={open} onClose={close} aria-label={t('slideLayouts.title')} className="max-w-3xl">
        <div className="flex flex-col gap-3 p-3">
          <h2 className="text-sm font-semibold">{t('slideLayouts.title')}</h2>
          <h3 className="text-muted-foreground text-xs font-medium">
            {current ? t('slideLayouts.groupArrange') : t('slideLayouts.groupEmpty')}
            {refused ? ` — ${t('slideLayouts.emptyOnly')}` : null}
          </h3>
          {group('empty')}
          <h3 className="text-muted-foreground text-xs font-medium">
            {t('slideLayouts.groupMedia')}
          </h3>
          {group('any')}
          <p className="text-muted-foreground min-h-[2.5em] text-sm" aria-live="polite">
            {picked ? description(picked) : null}
            {left ? <span className="text-foreground"> {left}</span> : null}
          </p>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" size="sm" onClick={close}>
              {t('common:cancel')}
            </Button>
            <Button
              type="button"
              size="sm"
              disabled={!picked}
              onClick={() => {
                if (picked) onApply(picked);
                close();
              }}
            >
              {t('timeline.layoutApply')}
            </Button>
          </div>
        </div>
      </Modal>
    </>
  );
}

/** A small slide: its headings, texts and media as bars and boxes, behind or alone. */
export function SlideSketch({ parts }: { parts: SketchPart[] }) {
  const behind = parts.includes('behind');
  const alone = parts.includes('alone');
  const side = parts.includes('left') ? 'left' : parts.includes('right') ? 'right' : null;
  if (side)
    return (
      <div
        aria-hidden
        className={cn(
          'bg-background flex aspect-video w-full gap-1 overflow-hidden rounded-sm border p-1.5',
          side === 'right' && 'flex-row-reverse',
        )}
      >
        <MediaBox className="w-2/5" />
        <span className="flex flex-1 flex-col justify-center gap-1">
          {parts.map((p, i) => (
            <SketchItem key={i} part={p} />
          ))}
        </span>
      </div>
    );
  return (
    <div
      aria-hidden
      className={cn(
        'relative flex aspect-video w-full flex-col justify-center gap-1 overflow-hidden rounded-sm border p-1.5',
        behind ? 'bg-primary/25' : 'bg-background',
      )}
    >
      {alone ? <MediaBox className="absolute inset-1" /> : null}
      {parts.map((p, i) => (
        <SketchItem key={i} part={p} />
      ))}
    </div>
  );
}

function SketchItem({ part }: { part: SketchPart }) {
  if (part === 'behind' || part === 'alone' || part === 'left' || part === 'right') return null;
  if (part === 'h1') return <span className="bg-foreground/70 mx-auto h-1.5 w-3/5 rounded-full" />;
  if (part === 'h2') return <span className="bg-foreground/50 mx-auto h-1 w-2/5 rounded-full" />;
  if (part === 'text')
    return (
      <span className="flex flex-col items-center gap-0.5">
        <span className="bg-foreground/25 h-0.5 w-4/5 rounded-full" />
        <span className="bg-foreground/25 h-0.5 w-3/5 rounded-full" />
      </span>
    );
  if (part === 'media') return <MediaBox className="min-h-0 flex-1" />;
  return (
    <span
      className="grid min-h-0 flex-1 gap-1"
      style={{ gridTemplateColumns: `repeat(${part.columns.length}, minmax(0, 1fr))` }}
    >
      {part.columns.map((col, i) => (
        <span key={i} className="flex min-h-0 flex-col justify-center gap-1">
          {col.map((p, k) => (
            <SketchItem key={k} part={p} />
          ))}
        </span>
      ))}
    </span>
  );
}

function MediaBox({ className }: { className?: string }) {
  return (
    <span
      className={cn(
        'bg-primary/20 text-primary flex items-center justify-center rounded-[2px]',
        className,
      )}
    >
      <ImageIcon className="size-3" />
    </span>
  );
}
