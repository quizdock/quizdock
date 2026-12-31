import type {
  ClosestRow,
  LeaderboardRow,
  LiveChoice,
  QuestionRevealPayload,
  QuestionStartPayload,
  SlideColumnsRatio,
  SlideImageSize,
  SlideLeafBlock,
  SlideShowPayload,
  SlideTextAlign,
  SlideTextSize,
} from '@quiz-dock/contracts';
import { TILE_RATIO, fillSlideBlocks, hasMediaBlock } from '@quiz-dock/contracts';
import {
  Fragment,
  type CSSProperties,
  type ReactNode,
  type RefObject,
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import { usePodiumMotion, useRevealMotion, useStandingsMotion } from './motion/primitives';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import { mediaFrame, type Reveal, useRevealStyle } from './media/media-frame';
import { Markdown } from '@/components/markdown';
import {
  COLOR_BG,
  COLOR_BG_SOFT,
  COLOR_FG,
  COLOR_TEXT,
  OPTION_BG_FALLBACK,
} from '@/lib/option-style';
import { cn } from '@/lib/utils';
import { Avatar } from './avatar';
import { BACKDROP_EDGE, BACKDROP_PANEL, PICKED_RING, Surface } from './surface';
import { themeBackdrop, useLiveTheme } from './theme';
import { VariablesContext } from '@/lib/variables';
import { SlidePlaybackContext, SlideSound, SlideVideoLayer, showsVideo } from './media/slide-media';
import { ShapeIcon } from '@/components/shape-icon';
import { choiceLabel, takesSeveral } from './interaction';
import { StruckCross } from './struck-cross';
import { mediaUrl } from '@/lib/media-url';
import type { QuestionClock, StepClock } from './use-countdown';
import { formatPercent } from '@/lib/format';
import { useEscape } from '@/lib/shortcuts';
import { severalRightIsSet } from '@/steps/step-caps';
import { editable } from './editable';

/**
 * Typography of the live screens is set **once per surface** and everything
 * inside is sized in `em`: the same component scales from a phone to a
 * projector by changing the base only. `stage` is the 1280×720 slide canvas
 * (scaled by transform), `screen` the projected page, `phone` the participant.
 */
export const TYPE_BASE = {
  stage: 'text-[20px]',
  // On the smaller side of the screen: a 16:9 projection runs out of height first.
  screen: 'text-[clamp(1rem,2.6vmin,2.5rem)]',
  phone: 'text-[clamp(1em,0.45rem_+_1.4vmin,1.5rem)]',
} as const;

/**
 * One answer layout for every screen (#92): two columns, as many rows as it takes,
 * so an answer sits at the same place on the projection and on the phone. An odd
 * last answer keeps the width of the others, centred on its own row.
 */
const ANSWER_GRID = 'grid w-full grid-cols-2 gap-[0.6em]';
const lastOdd = (index: number, count: number) =>
  count % 2 === 1 && index === count - 1
    ? 'col-span-2 w-[calc(50%-0.3em)] justify-self-center'
    : undefined;

/** Beyond this label length the tile text steps down a size. */
const OPTION_TILE_MAX_CHARS = 18;

/**
 * Grille d'options colorées + formes, le texte dans la tuile. `onPick` la rend
 * interactive (joueur à distance) ; `correctIds` met en évidence la bonne réponse au
 * reveal ; jamais de flag correct avant (anti-triche §7 — les options publiques n'en
 * portent pas).
 */
export function OptionGrid({
  options,
  onPick,
  selectedIds,
  correctIds,
  highlightIds,
  disabled,
  counts,
  answered = 0,
  struckIds,
  layout = 'tiles',
}: {
  options: LiveChoice[];
  onPick?: (optionId: string) => void;
  /** Options mises en évidence (réponse unique = 1 id ; multi = plusieurs). */
  selectedIds?: string[];
  correctIds?: string[];
  /**
   * Souligne en vert la/les bonne(s) réponse(s) **sans** estomper les autres —
   * indice réservé à l'animateur (console hôte), pas un reveal. Distinct de
   * `correctIds` (qui, lui, estompe les mauvaises au moment du reveal).
   */
  highlightIds?: string[];
  disabled?: boolean;
  /**
   * The reveal as gauges (UI system §2.2): with `correctIds`, each tile fills in
   * proportion to those who gave it and shows the count; the right one keeps its colour,
   * the others turn a low-contrast grey — never see-through.
   */
  counts?: Record<string, number>;
  /** How many people answered: what each count is a share of. */
  answered?: number;
  /** Struck by the 50:50: grey, crossed out, and never picked. */
  struckIds?: string[];
  /** `tiles`: the coloured tiles. `list` (a participant's reveal): the answers one under the other. */
  layout?: 'tiles' | 'list';
}) {
  const { t } = useTranslation('live');
  if (layout === 'list') {
    return (
      <OptionKey options={options} selectedIds={selectedIds} correctIds={correctIds} showPick />
    );
  }
  const many = options.length > 4;
  const long = options.some((o) => o.text.length > OPTION_TILE_MAX_CHARS);
  const gauges = counts && correctIds;
  return (
    <div className={cn('qd-answers', ANSWER_GRID)}>
      {options.map((o, i) => {
        const isCorrect = correctIds?.includes(o.id);
        const isPicked = selectedIds?.includes(o.id) ?? false;
        const isHinted = highlightIds?.includes(o.id); // indice animateur (outline verte)
        const struck = struckIds?.includes(o.id) ?? false;
        const dimmed = correctIds && !isCorrect; // au reveal, estompe les mauvaises
        const Tag = onPick ? 'button' : 'div';
        const n = counts?.[o.id] ?? 0;
        const pct = answered > 0 ? Math.round((n / answered) * 100) : 0;
        return (
          <Tag
            key={o.id}
            type={onPick ? 'button' : undefined}
            disabled={onPick ? disabled || struck : undefined}
            onClick={onPick ? () => onPick(o.id) : undefined}
            aria-pressed={onPick ? isPicked : undefined}
            aria-disabled={struck || undefined}
            data-struck={struck || undefined}
            {...editable(`option:${o.id}`)}
            data-color={o.color}
            data-correct={correctIds ? String(!!isCorrect) : undefined}
            data-picked={isPicked || undefined}
            className={cn(
              'qd-answer flex items-center gap-[0.6em] rounded-[0.75em] px-[0.9em] py-[0.45em] text-left leading-[1em] font-semibold shadow transition [text-shadow:none]',
              COLOR_FG[o.color ?? ''] ?? 'text-white',
              // Five answers and more: lower tiles, so four rows still leave room above.
              many ? 'min-h-[2.6em]' : 'min-h-[3.25em]',
              long ? 'text-[0.95em]' : many ? 'text-[1em]' : 'text-[1.125em]',
              lastOdd(i, options.length),
              COLOR_BG[o.color ?? ''] ?? OPTION_BG_FALLBACK,
              onPick &&
                !disabled &&
                !struck &&
                'hover:brightness-110 active:scale-[0.98] cursor-pointer',
              struck && 'bg-answer-off text-answer-off-text relative font-medium shadow-none',
              // Greyed, not see-through: a faded tile would melt into a background.
              dimmed && !gauges && 'brightness-75 grayscale',
              gauges && !isCorrect && 'text-answer-off-text font-medium',
              isPicked ? PICKED_RING : BACKDROP_EDGE,
              isHinted && 'outline-success outline outline-2 outline-offset-2',
            )}
            aria-label={
              gauges
                ? `${choiceLabel(o)} · ${n}`
                : struck
                  ? t('fifty.struckLabel', { answer: choiceLabel(o) })
                  : choiceLabel(o)
            }
            style={gauges ? { background: gaugeFill(o.color, pct, !!isCorrect) } : undefined}
          >
            {struck ? <StruckCross /> : null}
            <span aria-hidden className="shrink-0 text-[1.35em] leading-none">
              <ShapeIcon shape={o.shape} slot={o.color} index={i} />
            </span>
            {o.text ? (
              <Markdown
                profile="inline"
                className="min-w-0 flex-1 leading-[1em] [overflow-wrap:anywhere]"
              >
                {o.text}
              </Markdown>
            ) : null}
            {isCorrect ? <CorrectMark className={gauges ? undefined : 'ml-auto'} /> : null}
            {gauges ? (
              <span className="ml-auto shrink-0 text-right leading-none tabular-nums">
                {n}
                <span className="ml-[0.4em] text-[0.65em] font-medium opacity-85">
                  {formatPercent(pct / 100)}
                </span>
              </span>
            ) : null}
          </Tag>
        );
      })}
    </div>
  );
}

/**
 * A reveal tile's fill: its share of the answers from the left. The right answer
 * in its own colour over a darker shade of it; a wrong one in two light greys.
 */
function gaugeFill(color: string | undefined, pct: number, correct: boolean): string {
  if (!correct) {
    return `linear-gradient(to right, var(--answer-off-fill) ${pct}%, var(--answer-off) ${pct}%)`;
  }
  const c = color && COLOR_BG[color] ? `var(--answer-${color})` : 'var(--answer-none)';
  return `linear-gradient(to right, ${c} ${pct}%, color-mix(in oklab, ${c} 55%, black) ${pct}%)`;
}

/** The answers, in reading order, keyed by colour and shape (the phone's legend for the tiles). */
export function OptionKey({
  options,
  selectedIds,
  correctIds,
  showPick = false,
}: {
  options: LiveChoice[];
  selectedIds?: string[];
  correctIds?: string[];
  /** Tags this participant's pick (a reveal), rather than only shading it. */
  showPick?: boolean;
}) {
  const { t } = useTranslation('live');
  const picked = (id: string) => selectedIds?.includes(id) ?? false;
  return (
    <ol
      className={cn('qd-answers flex w-full flex-col gap-[0.4em] text-left', BACKDROP_PANEL)}
      data-layout="list"
    >
      {options.map((o, i) => (
        <li
          key={o.id}
          {...editable(`option:${o.id}`)}
          data-color={o.color}
          data-correct={correctIds ? String(correctIds.includes(o.id)) : undefined}
          data-picked={picked(o.id) || undefined}
          className={cn(
            'qd-answer flex items-center gap-[0.6em] rounded-[0.5em] px-[0.6em] py-[0.4em] leading-snug',
            picked(o.id) && 'bg-foreground/10 font-semibold',
            correctIds && !correctIds.includes(o.id) && 'opacity-50',
          )}
        >
          <span
            aria-hidden
            className={cn('shrink-0 text-[1.25em] leading-none', COLOR_TEXT[o.color ?? ''])}
          >
            <ShapeIcon shape={o.shape} slot={o.color} index={i} />
          </span>
          {o.picture ? <OptionThumb picture={o.picture} /> : null}
          {o.text ? (
            <Markdown
              profile="inline"
              className="min-w-0 flex-1 leading-[1em] [overflow-wrap:anywhere]"
            >
              {o.text}
            </Markdown>
          ) : o.picture?.alt ? (
            <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">{o.picture.alt}</span>
          ) : null}
          {/* At the reveal: the right answer(s) and what this participant picked. */}
          {correctIds?.includes(o.id) ? <CorrectMark /> : null}
          {showPick && picked(o.id) ? (
            <span className="text-muted-foreground shrink-0 text-[0.8em]">
              {t('reveal.yourPick')}
            </span>
          ) : null}
        </li>
      ))}
    </ol>
  );
}

/**
 * The tap targets of a phone in the room: colour + shape only, big and steady
 * whatever the labels — the text is read on the projection, at the same place.
 */
export function OptionTiles({
  options,
  onPick,
  selectedIds,
  correctIds,
  disabled,
  struckIds,
}: {
  options: LiveChoice[];
  onPick?: (optionId: string) => void;
  selectedIds?: string[];
  correctIds?: string[];
  disabled?: boolean;
  /** Struck by the 50:50: grey, crossed out, and never picked. */
  struckIds?: string[];
}) {
  const { t } = useTranslation('live');
  const many = options.length > 4;
  return (
    <div className={cn('qd-answers', ANSWER_GRID)}>
      {options.map((o, i) => {
        const isCorrect = correctIds?.includes(o.id);
        const isPicked = selectedIds?.includes(o.id) ?? false;
        const struck = struckIds?.includes(o.id) ?? false;
        const Tag = onPick ? 'button' : 'div';
        return (
          <Tag
            key={o.id}
            type={onPick ? 'button' : undefined}
            disabled={onPick ? disabled || struck : undefined}
            onClick={onPick ? () => onPick(o.id) : undefined}
            aria-label={
              struck ? t('fifty.struckLabel', { answer: choiceLabel(o) }) : choiceLabel(o)
            }
            aria-disabled={struck || undefined}
            data-struck={struck || undefined}
            aria-pressed={onPick ? isPicked : undefined}
            {...editable(`option:${o.id}`)}
            data-color={o.color}
            data-correct={correctIds ? String(!!isCorrect) : undefined}
            data-picked={isPicked || undefined}
            className={cn(
              'qd-answer relative flex items-center justify-center rounded-[0.75em] text-[1.6em] leading-none shadow transition [text-shadow:none]',
              COLOR_FG[o.color ?? ''] ?? 'text-white',
              // Low enough to leave the prompt its room; five answers and more, lower still.
              many ? 'min-h-[2em]' : 'min-h-[2.75em]',
              lastOdd(i, options.length),
              COLOR_BG[o.color ?? ''] ?? OPTION_BG_FALLBACK,
              onPick &&
                !disabled &&
                !struck &&
                'hover:brightness-110 active:scale-[0.97] cursor-pointer',
              correctIds && !isCorrect && 'brightness-75 grayscale',
              struck && 'bg-answer-off text-answer-off-text shadow-none',
              isPicked ? PICKED_RING : BACKDROP_EDGE,
            )}
          >
            {struck ? <StruckCross /> : null}
            <span aria-hidden>
              <ShapeIcon shape={o.shape} slot={o.color} index={i} />
            </span>
            {/* A state is a mark, never a ring colour alone. */}
            {isCorrect ? (
              <CorrectMark className="absolute -top-[0.3em] -left-[0.3em] text-[0.5em]" />
            ) : null}
            {isPicked ? (
              <span
                aria-hidden
                className="absolute -top-[0.3em] -right-[0.3em] inline-flex size-[1.3em] items-center justify-center rounded-full bg-white text-[0.5em] font-bold text-neutral-900 ring-2 ring-black"
              >
                ✓
              </span>
            ) : null}
          </Tag>
        );
      })}
    </div>
  );
}

/** The right answer's mark: a filled tick with a two-tone edge, readable on a tile or a background. */
function CorrectMark({ className }: { className?: string }) {
  const { t } = useTranslation('live');
  return (
    <span
      className={cn(
        'bg-success text-success-foreground inline-flex size-[1.3em] shrink-0 items-center justify-center rounded-full text-[0.85em] font-bold ring-1 ring-black/70 ring-offset-1 ring-offset-white/70 [text-shadow:none]',
        className,
      )}
    >
      <span aria-hidden>✓</span>
      {/* Said, not only seen: the right answer is otherwise shown by colour alone. */}
      <span className="sr-only">{t('reveal.correctOption')}</span>
    </span>
  );
}

/** An answer's picture, small, cropped as its tile (a list row, a distribution bar). */
function OptionThumb({ picture }: { picture: NonNullable<LiveChoice['picture']> }) {
  return (
    <img
      src={picture.src}
      alt=""
      className="h-[1.9em] shrink-0 rounded-[0.3em] object-cover"
      style={{ aspectRatio: TILE_RATIO }}
    />
  );
}

/** Répartition des réponses par option (barres) — affichée au reveal (§3.3/§4.2). */
export function Distribution({
  options,
  reveal,
}: {
  options: LiveChoice[];
  reveal: QuestionRevealPayload;
}) {
  const counts = reveal.tally.counts ?? {};
  // Of the people, not of the ticks: several may be given.
  const total = reveal.tally.answered || 1;
  // Nothing right to mark (a poll): no answer steps back.
  const marked = reveal.correct.length > 0;
  const ref = useRef<HTMLUListElement>(null);
  useRevealMotion(ref, options.map((o) => o.id).join('|'));
  return (
    <ul
      ref={ref}
      data-motion="own"
      className={cn('qd-distribution flex w-full flex-col gap-[0.5em]', BACKDROP_PANEL)}
    >
      {options.map((o, i) => {
        const n = counts[o.id] ?? 0;
        const pct = Math.round((n / total) * 100);
        const isCorrect = reveal.correct.includes(o.id);
        return (
          <li
            key={o.id}
            data-dim={(marked && !isCorrect) || undefined}
            className={cn(
              'flex items-center gap-[0.5em]',
              // The right answer stands out: full colour and an outline; the others step back.
              marked && !isCorrect && 'opacity-50 grayscale-[0.4]',
            )}
          >
            {/* Same colour + shape codes as the answer grid, so the reveal reads like the question. */}
            <span
              aria-hidden
              className={cn(
                'w-[1.5em] text-center text-[1.25em] leading-none',
                COLOR_TEXT[o.color ?? ''],
              )}
            >
              <ShapeIcon shape={o.shape} slot={o.color} index={i} />
            </span>
            {/* A picture answer shows its picture: the bar alone would say only its colour. */}
            {o.picture ? <OptionThumb picture={o.picture} /> : null}
            <div
              className={cn(
                'relative h-[1.9em] flex-1 overflow-hidden rounded-[0.35em]',
                COLOR_BG_SOFT[o.color ?? ''] ?? 'bg-muted',
                isCorrect && COLOR_TEXT[o.color ?? ''],
                isCorrect && 'outline outline-[0.15em] outline-offset-[0.15em] outline-current',
              )}
            >
              <div
                data-fill
                className={cn('h-full', COLOR_BG[o.color ?? ''] ?? OPTION_BG_FALLBACK)}
                style={{ width: `${pct}%` }}
              />
              {/* Intitulé de la réponse en surimpression de la barre. */}
              <span
                className={cn(
                  'text-foreground absolute inset-0 flex items-center px-[0.75em] text-[0.95em] font-medium',
                  isCorrect && 'font-bold',
                )}
              >
                {choiceLabel(o)}
              </span>
            </div>
            {/* Fixed slots (count, then the ✓ badge) so the column stays aligned across rows. */}
            <span className="w-[2.5em] text-right text-[0.95em] tabular-nums">{n}</span>
            <span
              aria-label={isCorrect ? '✓' : undefined}
              data-mark={isCorrect || undefined}
              className={cn(
                'inline-flex size-[1.4em] shrink-0 items-center justify-center rounded-full text-[0.95em]',
                isCorrect && 'bg-success text-success-foreground',
              )}
            >
              {isCorrect ? '✓' : ''}
            </span>
          </li>
        );
      })}
    </ul>
  );
}

/** Numeric `closest`: the answers from the closest to the farthest, with the points earned. */
export function ClosestList({ rows }: { rows: ClosestRow[] }) {
  const { t } = useTranslation('live');
  if (rows.length === 0) return null;
  return (
    <div className={cn('qd-closest flex w-full max-w-[28em] flex-col gap-[0.4em]', BACKDROP_PANEL)}>
      <h3 className="text-muted-foreground text-[0.9em] font-semibold">
        {t('reveal.closestTitle')}
      </h3>
      <ol className="flex w-full flex-col gap-[0.3em]">
        {rows.map((r) => (
          <li
            key={`${r.rank}-${r.nickname}`}
            className={cn(
              'flex items-center gap-[0.5em] rounded-[0.3em] px-[0.6em] py-[0.3em]',
              r.rank === 1 ? 'bg-success/15 font-semibold' : 'bg-muted/60',
            )}
          >
            <span className="text-muted-foreground w-[1.5em] tabular-nums">{r.rank}.</span>
            <Avatar name={r.avatar || r.nickname} size="1.6em" />
            <span className="min-w-0 flex-1 truncate text-left" title={r.nickname}>
              {r.nickname}
            </span>
            <span className="tabular-nums">{r.value}</span>
            <span className="text-muted-foreground w-[4.5em] text-right text-[0.85em] tabular-nums">
              {t('reveal.closestDistance', { distance: +r.distance.toFixed(2) })}
            </span>
            <span className="w-[3.5em] text-right tabular-nums">+{r.points}</span>
          </li>
        ))}
      </ol>
    </div>
  );
}

/**
 * What kind of answer the question expects (several right answers, all or
 * nothing, tolerance…) and how it scores — shown with the question on the
 * projection and on the phone, so the rules never surprise anyone.
 */
/**
 * The media attached to a question, on every screen that shows the question
 * (#41). Images only for now: an audio question raises its own questions — one
 * source of sound in a room, every device when people are remote — and is left
 * alone rather than half-answered.
 *
 * `maxClassName` caps the height per screen: on a phone the answer zone must
 * stay where the thumb expects it, on a projected screen the image can breathe.
 * The alternative text is generic because a question carries no authored one;
 * the prompt right next to it is what actually describes the question.
 */
export function QuestionMedia({
  media,
  className,
  zoomable = false,
  reveal = null,
}: {
  media: QuestionStartPayload['media'] | undefined;
  className?: string;
  /** A phone's picture: a tap opens it over the whole screen, another closes it. */
  zoomable?: boolean;
  /** Its progressive reveal: blurred as on the projection, never opened sharp meanwhile. */
  reveal?: Reveal | null;
}) {
  const { t } = useTranslation('live');
  const visual = media?.visual;
  const revealed = useRevealStyle(visual?.kind === 'image' ? reveal : null, false);
  if (visual?.kind !== 'image') return null;
  // Framed, filled and cropped as the author set it (SPECIFICATIONS-QUESTION-PICTURE).
  const look = mediaFrame(media?.style, false);
  // What the author wrote (#43), or a generic label saying an image is there —
  // never an empty alt, which would hide the image from a screen reader entirely
  // while it carries the question for everyone else.
  const alt = visual.alt?.trim() || t('question.mediaAlt');
  const img = (
    <img
      src={visual.url}
      alt={alt}
      className={cn(
        'mx-auto rounded-lg',
        look.fill === 'cover' ? 'object-cover' : 'object-contain',
        className,
      )}
      style={{ aspectRatio: look.ratio ?? undefined, objectPosition: look.focus, ...revealed }}
    />
  );
  // Revealing: clipped, its blur kept in its place, and not opened over the screen.
  if (revealed) {
    return <div className="mx-auto w-fit max-w-full overflow-hidden rounded-lg">{img}</div>;
  }
  return zoomable ? (
    <ZoomableImage src={visual.url} alt={alt}>
      {img}
    </ZoomableImage>
  ) : (
    img
  );
}

/**
 * A picture that opens over the whole screen on a tap and closes on the next
 * (or Escape). The page's clock stays above it: time keeps running.
 */
export function ZoomableImage({
  src,
  alt,
  children,
  className,
}: {
  src: string;
  alt: string;
  /** The picture as it sits in the page. */
  children: ReactNode;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const overlay = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    overlay.current?.focus();
  }, [open]);
  useEscape(() => setOpen(false), open);
  return (
    <>
      <button
        type="button"
        aria-haspopup="dialog"
        onClick={() => setOpen(true)}
        className={cn('mx-auto block max-w-full cursor-zoom-in', className)}
      >
        {children}
      </button>
      {open
        ? createPortal(
            <div
              ref={overlay}
              role="dialog"
              aria-modal="true"
              aria-label={alt}
              tabIndex={-1}
              onClick={() => setOpen(false)}
              className="fixed inset-0 z-40 flex cursor-zoom-out items-center justify-center bg-black/90 p-[1em] outline-none"
            >
              <img src={src} alt={alt} className="max-h-full max-w-full object-contain" />
            </div>,
            document.body,
          )
        : null}
    </>
  );
}

/**
 * The colour of a question's time, the same on every screen (console, projection,
 * phones): green, amber from half the time, red on the last fifth; grey while paused.
 */
export function timeTone(share: number, paused: boolean): string {
  return TONE_BG[toneOf(share, paused)];
}

type TimeTone = 'ok' | 'warning' | 'critical' | 'paused';
const TONE_BG: Record<TimeTone, string> = {
  ok: 'bg-success',
  warning: 'bg-warning',
  critical: 'bg-destructive',
  paused: 'bg-muted-foreground',
};
function toneOf(share: number, paused: boolean): TimeTone {
  if (paused) return 'paused';
  if (share <= 0.2) return 'critical';
  if (share <= 0.5) return 'warning';
  return 'ok';
}

/**
 * The question's clock as a draining bar across the top, the seconds and their
 * icon at its right end (#92): the prompt gets the room a big number took.
 */
export function TimerBar({
  remaining,
  totalS,
  icon,
  label,
  paused = false,
  reading = false,
  className,
}: {
  remaining: number;
  /** The full time, for the bar's length; unknown (0) draws it full. */
  totalS: number;
  icon: string;
  label: string;
  paused?: boolean;
  /** Before the answers open: the bar runs stripes, red, the count stands still. */
  reading?: boolean;
  className?: string;
}) {
  const total = Math.max(totalS, remaining);
  const share = total > 0 ? remaining / total : 1;
  return (
    <div
      {...editable('time')}
      role="timer"
      aria-label={label}
      data-tone={reading ? 'reading' : toneOf(share, paused)}
      // Paused, it says so by its grey and its sign, never by fading: a weak projector or
      // a bright room would lose it.
      className={cn('qd-timer flex w-full items-center gap-[0.6em]', className)}
    >
      <div className={cn('bg-muted h-[0.5em] flex-1 overflow-hidden rounded-full', BACKDROP_EDGE)}>
        <div
          className={cn(
            'h-full rounded-full transition-[width,background-color] duration-1000 ease-linear',
            reading ? 'qd-reading bg-destructive' : timeTone(share, paused),
          )}
          style={{ width: reading ? '100%' : `${share * 100}%` }}
        />
      </div>
      <span
        className={cn(
          'shrink-0 font-bold whitespace-nowrap tabular-nums',
          reading && 'text-destructive',
        )}
      >
        <span aria-hidden>{icon}</span> {remaining}
      </span>
    </div>
  );
}

/** The question's clock as a bar, the same on every surface (see `useQuestionClock`). */
export function QuestionClockBar({
  clock,
  className,
}: {
  clock: QuestionClock;
  className?: string;
}) {
  const { t } = useTranslation('live');
  return (
    <TimerBar
      remaining={clock.remaining}
      totalS={clock.totalS}
      icon={clock.listening ? '🎧' : clock.paused ? '⏸' : '⏱'}
      label={clock.listening ? t('screen.listening') : t('screen.timeRemaining')}
      paused={clock.paused}
      reading={clock.reading}
      className={className}
    />
  );
}

/** A slide's clock (see `useSlideClock`), as a question's. */
export function SlideClockBar({ clock, className }: { clock: StepClock; className?: string }) {
  const { t } = useTranslation('live');
  return (
    <TimerBar
      remaining={clock.remaining}
      totalS={clock.totalS}
      icon={clock.paused ? '⏸' : '⏱'}
      label={t('screen.timeRemaining')}
      paused={clock.paused}
      className={className}
    />
  );
}

export function AnswerRules({
  question,
  className,
}: {
  question: QuestionStartPayload;
  className?: string;
}) {
  const { t } = useTranslation('live');
  const badge = !question.interaction.graded
    ? null
    : question.basePoints >= 2000
      ? t('rules.double')
      : null;
  // A scoring variant has its own wording (closest wins, partial credit, typos forgiven).
  const scoring = question.scoring ?? 'standard';
  // A type whose author sets it reads as one or several to pick (an image choice's pictures).
  const kind =
    severalRightIsSet(question.type) && takesSeveral(question.interaction)
      ? `${question.type}_multi`
      : question.type;
  const ruleKey = scoring !== 'standard' ? `rules.${kind}_${scoring}` : `rules.${kind}`;
  return (
    <p
      className={cn(
        'qd-rules text-muted-foreground flex flex-wrap items-center justify-center gap-[0.5em] text-[0.9em]',
        className,
      )}
    >
      <span>{t(ruleKey, { defaultValue: t(`rules.${kind}`) })}</span>
      {badge ? (
        <span
          className={cn(
            'bg-warning/20 text-warning-text rounded-full px-[0.6em] py-[0.1em] text-[0.85em] font-semibold',
            // Opaque on a background: a tint would take the colour of whatever is behind.
            'on-backdrop:bg-warning on-backdrop:text-neutral-950 [text-shadow:none]',
            BACKDROP_EDGE,
          )}
        >
          {badge}
        </span>
      ) : null}
    </p>
  );
}

/**
 * Explanation of the answer (#5): Markdown, present in the reveal payload only
 * when the question has one. Same block on the projected screen, the host
 * console and the participant's phone.
 */
export function AnswerExplanation({
  reveal,
  className,
}: {
  reveal: QuestionRevealPayload;
  className?: string;
}) {
  const { t } = useTranslation('live');
  if (!reveal.answerExplanation) return null;
  return (
    <section
      aria-label={t('reveal.explanation')}
      {...editable('explanation')}
      className={cn(
        'qd-explanation w-full rounded-[0.5em] border bg-muted/40 px-[1em] py-[0.75em] text-left',
        BACKDROP_PANEL,
        className,
      )}
    >
      <h3 className="text-muted-foreground mb-[0.25em] text-[0.8em] font-semibold uppercase tracking-wide">
        {t('reveal.explanation')}
      </h3>
      <Markdown>{reveal.answerExplanation}</Markdown>
    </section>
  );
}

/**
 * Columns stand side by side while each keeps some fifteen characters a line; on a
 * narrower slide (a phone held upright) they stack, in reading order. Measured on the
 * slide, not the window: the projection's stage and its miniatures keep their columns.
 */
const TWO_COLUMNS = {
  grid: '@min-[30rem]/slide:grid-cols-(--columns)',
  /** Stacked with a media: rows as high as what they hold, in the middle. */
  withMedia: '@max-[30rem]/slide:content-center',
  /** Stacked, the media has a height of its own: it no longer takes what the text leaves. */
  media: '@max-[30rem]/slide:aspect-video @max-[30rem]/slide:w-full @max-[30rem]/slide:flex-none',
};
const THREE_COLUMNS = {
  grid: '@min-[40rem]/slide:grid-cols-(--columns)',
  withMedia: '@max-[40rem]/slide:content-center',
  media: '@max-[40rem]/slide:aspect-video @max-[40rem]/slide:w-full @max-[40rem]/slide:flex-none',
};
const stacking = (columns: number) => (columns > 2 ? THREE_COLUMNS : TWO_COLUMNS);

/**
 * A content slide (#7): a composition of blocks on the whole surface — no
 * max-width, the projected screen is a slide, not a document. Optional
 * full-cover background with light/dark text and a subtitle-like outline.
 */
export function SlideView({
  slide,
  head,
}: {
  slide: SlideShowPayload;
  /** A line over its content, on its background: its clock. */
  head?: ReactNode;
}) {
  const playback = useContext(SlidePlaybackContext);
  // The room's variables, filled here (the quiz's came filled from the server).
  const variables = useContext(VariablesContext);
  const blocks = fillSlideBlocks(slide.blocks, variables);
  // A phone in the room shows the slide's background, not its video (the big screen does).
  const video = slide.video && showsVideo(slide.video, playback) ? slide.video : null;
  // Its visual — its video, else its picture — and where it sits against the blocks
  // (SPECIFICATIONS-STEP-EDITOR): behind them, as a slide's video always was, or placed as
  // a question's against its text.
  const image = video ? null : (slide.image ?? null);
  const position = (video || image) && slide.position ? slide.position : 'behind';
  const behind = position === 'behind';
  // Placed in the content, it sits where its block is (SPECIFICATIONS-SLIDE-LAYOUTS);
  // a slide without that block keeps its position against the blocks.
  const inBlocks = !behind && position !== 'alone' && hasMediaBlock(blocks);
  // Beside the text: on one side of all the blocks, or in one of so many columns.
  const side = !inBlocks && (position === 'left' || position === 'right');
  const abreast = side
    ? 2
    : inBlocks
      ? (blocks
          .filter((b) => b.type === 'columns')
          .find((b) => b.columns.some((c) => c.some((l) => l.type === 'media')))?.columns.length ??
        0)
      : 0;
  const look = mediaFrame(slide.style, behind);
  const picture = image ? (
    <img
      src={image.url}
      alt={image.alt?.trim() ?? ''}
      className={cn(
        'absolute inset-0 h-full w-full',
        look.fill === 'cover' ? 'object-cover' : 'object-contain',
      )}
      style={{ objectPosition: look.focus }}
    />
  ) : null;
  const behindLayer = !behind ? null : video ? (
    <SlideVideoLayer video={video} focus={look.focus} />
  ) : picture ? (
    <div className="absolute inset-0" {...editable('media')}>
      {picture}
    </div>
  ) : null;
  const placed =
    behind || (!video && !image) ? null : (
      // Placed against the blocks: as large as its room allows, in its own frame.
      <div
        className={cn(
          'relative min-h-0 min-w-0 flex-1 overflow-hidden rounded-[0.5em]',
          abreast > 0 && stacking(abreast).media,
        )}
        style={look.box}
        {...editable('media')}
      >
        {video ? (
          <SlideVideoLayer
            video={video}
            focus={look.focus}
            placed={{
              boxClassName: 'absolute inset-0 h-full w-full max-w-none aspect-auto',
              frame: look.frame,
              cover: look.fill === 'cover',
            }}
          />
        ) : look.frame ? (
          <div className="overflow-hidden" style={look.frame}>
            {picture}
          </div>
        ) : (
          picture
        )}
      </div>
    );
  // No background of its own: the quiz theme's (docs/themes.md), with its text tone.
  const theme = useLiveTheme();
  const themed = slide.background || behindLayer ? null : themeBackdrop(theme);
  // Its media block: the placed media there, the first one alone (one per slide).
  let mediaShown = false;
  const leafView = (leaf: SlideLeafBlock) => {
    if (leaf.type !== 'media') return <SlideBlockView key={leaf.id} block={leaf} />;
    if (!inBlocks || mediaShown) return null;
    mediaShown = true;
    return <Fragment key={leaf.id}>{placed}</Fragment>;
  };
  const content = (
    <>
      {blocks.map((b) => {
        if (b.type !== 'columns') return leafView(b);
        // Columns holding the media take the room left, so that it has a height.
        const holdsMedia = inBlocks && b.columns.some((c) => c.some((l) => l.type === 'media'));
        return (
          <div
            key={b.id}
            className={cn(
              'grid grid-cols-1 gap-[2em]',
              stacking(b.columns.length).grid,
              holdsMedia
                ? cn('min-h-0 flex-1', stacking(b.columns.length).withMedia)
                : 'items-start',
            )}
            style={{ '--columns': columnsTemplate(b.columns.length, b.ratio) } as CSSProperties}
          >
            {b.columns.map((col, i) => (
              <div
                key={i}
                className={cn(
                  'flex min-w-0 flex-col gap-[1em]',
                  holdsMedia && 'min-h-0 justify-center',
                )}
              >
                {col.map(leafView)}
              </div>
            ))}
          </div>
        );
      })}
    </>
  );
  return (
    <Surface
      background={slide.background ?? themed?.background}
      // Its visual behind the content (#125), played as the screen's playback says.
      backdrop={behindLayer}
      edit={behindLayer ? 'media' : 'background'}
      textTone={themed?.textTone ?? slide.textTone}
      textOutline={slide.textOutline}
      // No explicit height: a flex parent stretches it (`h-full` would opt out of stretching).
      className="qd-slide @container/slide w-full flex-1"
    >
      {head ? <div className="px-[2em] pt-[1em]">{head}</div> : null}
      <article
        className={cn(
          'flex min-h-0 w-full flex-1 gap-[1.5em] p-[2em]',
          side
            ? 'flex-col justify-center @min-[30rem]/slide:flex-row @min-[30rem]/slide:items-stretch'
            : 'flex-col justify-center',
        )}
      >
        {placed && !inBlocks && (position === 'top' || position === 'left') ? placed : null}
        {position === 'alone' ? (
          // The visual in the blocks' place: they stay for a screen reader.
          <div className="sr-only">{content}</div>
        ) : (
          <div
            className={cn(
              'flex min-h-0 min-w-0 flex-col justify-center gap-[1.5em]',
              placed && !inBlocks ? 'shrink-0' : 'flex-1',
              side && '@min-[30rem]/slide:flex-1',
            )}
          >
            {content}
          </div>
        )}
        {placed &&
        !inBlocks &&
        (position === 'bottom' || position === 'right' || position === 'alone')
          ? placed
          : null}
        {/* Its sound (#125), under the content: drawn at its size, hidden by default. */}
        {slide.audio ? <SlideSound audio={slide.audio} /> : null}
      </article>
    </Surface>
  );
}

/** Grid template for a columns block: equal columns, or a 1-2 / 2-1 split for two. */
function columnsTemplate(count: number, ratio?: SlideColumnsRatio): string {
  if (count === 2 && ratio === '1-2') return 'minmax(0, 1fr) minmax(0, 2fr)';
  if (count === 2 && ratio === '2-1') return 'minmax(0, 2fr) minmax(0, 1fr)';
  return `repeat(${count}, minmax(0, 1fr))`;
}

/** Text blocks are centred unless the author says otherwise (a slide, not a document). */
const TEXT_ALIGN: Record<SlideTextAlign, string> = {
  left: 'text-left [&_ul]:text-left [&_ol]:text-left',
  center: 'text-center [&_ul]:inline-block [&_ul]:text-left [&_ol]:inline-block [&_ol]:text-left',
  right: 'text-right [&_ul]:text-left [&_ol]:text-left',
};

/** Text block sizes, relative to the surface base (20 px base → 20 / 30 / 40 px on the stage). */
const TEXT_SIZE: Record<SlideTextSize, string> = {
  small: 'text-[1em]',
  medium: 'text-[1.5em]',
  large: 'text-[2em]',
};

const IMAGE_WIDTH: Record<SlideImageSize, string> = {
  small: 'w-1/3',
  medium: 'w-1/2',
  large: 'w-3/4',
  full: 'w-full',
};

function SlideBlockView({ block }: { block: SlideLeafBlock }) {
  switch (block.type) {
    case 'heading':
      return block.level === 1 ? (
        <h1
          {...editable(`block:${block.id}`)}
          className={cn(
            'text-[3em] leading-tight font-bold text-balance',
            TEXT_ALIGN[block.align ?? 'center'],
          )}
        >
          {block.text}
        </h1>
      ) : (
        <h2
          {...editable(`block:${block.id}`)}
          className={cn(
            'text-[2em] leading-snug font-semibold text-balance',
            TEXT_ALIGN[block.align ?? 'center'],
          )}
        >
          {block.text}
        </h2>
      );
    case 'text':
      return (
        <Markdown
          {...editable(`block:${block.id}`)}
          className={cn(
            'w-full leading-relaxed',
            TEXT_ALIGN[block.align ?? 'center'],
            TEXT_SIZE[block.size ?? 'medium'],
          )}
        >
          {block.md}
        </Markdown>
      );
    case 'image':
      return (
        <img
          {...editable(`block:${block.id}`)}
          src={block.url ?? mediaUrl(block.mediaId)}
          alt=""
          className={cn(
            'max-h-[18em] rounded-[0.5em] object-contain',
            IMAGE_WIDTH[block.size],
            block.align === 'center' ? 'mx-auto' : block.align === 'right' ? 'ml-auto' : 'mr-auto',
          )}
        />
      );
    case 'media':
      // Drawn by SlideView, where the slide's media is placed in its blocks.
      return null;
  }
}

/**
 * Classement en liste (une ligne par participant, top `max`) avec **barre de
 * progression** proportionnelle au score du leader. Surligne le joueur courant si
 * `highlightRank` est fourni. Utilisé à l'affichage de la réponse (entre questions).
 */
export function LeaderboardList({
  rows,
  highlightRank,
  max = 10,
  track,
}: {
  rows: LeaderboardRow[];
  highlightRank?: number;
  max?: number;
  /** Which standings these are, for the rows to slide from their previous place. */
  track?: string;
}) {
  const shown = rows.slice(0, max);
  const topScore = Math.max(0, ...shown.map((r) => r.score));
  const ref = useRef<HTMLOListElement>(null);
  useStandingsMotion(ref, shown, track);
  return (
    <ol
      ref={ref}
      data-motion="own"
      className={cn('qd-leaderboard flex w-full flex-col gap-[0.4em]', BACKDROP_PANEL)}
    >
      {shown.map((r) => (
        <StandingsRow key={r.nickname} row={r} topScore={topScore} me={r.rank === highlightRank} />
      ))}
    </ol>
  );
}

/**
 * Standings under their title, as many whole rows as the height it is given holds, `max` at
 * most: beside a podium, or under it.
 */
export function FittedStandings({
  title,
  rows,
  max = 10,
  track,
  className,
}: {
  title: ReactNode;
  rows: LeaderboardRow[];
  max?: number;
  track?: string;
  className?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const count = Math.min(rows.length, max);
  const { fit } = useRowsThatFit(ref, count, 1);
  return (
    <div ref={ref} className={cn('flex min-h-0 flex-col gap-[0.6em]', className)}>
      {/* Without the height for a single row, nothing: it keeps its place, to be measured. */}
      <h3
        className={cn('text-muted-foreground text-[1.1em] font-semibold', fit > 0 || 'invisible')}
      >
        {title}
      </h3>
      {fit > 0 ? <LeaderboardList rows={rows} max={fit} track={track} /> : null}
    </div>
  );
}

/** One player of a ranked list: rank, avatar, nickname, score, on a bar as long as the score. */
function StandingsRow({
  row,
  topScore,
  me,
}: {
  row: LeaderboardRow;
  topScore: number;
  me: boolean;
}) {
  const { t } = useTranslation('live');
  const pct = topScore > 0 ? Math.round((row.score / topScore) * 100) : 0;
  return (
    <li
      // A player keeps their row from one showing to the next: it slides to its new place.
      data-row={row.nickname}
      data-rank={row.rank}
      data-you={me || undefined}
      className={cn(
        // Its own band under the score's bar: a row stays a row at 0 points, in either mode.
        'qd-leaderboard-row bg-muted/50 relative flex items-center gap-[0.5em] overflow-hidden rounded-[0.3em] px-[0.75em] py-[0.4em]',
        me ? 'ring-primary font-semibold ring-2' : '',
      )}
    >
      {/* Barre de progression (fond) : largeur ∝ score / score du leader. */}
      <div
        className={cn('absolute inset-y-0 left-0', me ? 'bg-primary/25' : 'bg-primary/15')}
        style={{ width: `${pct}%` }}
        aria-hidden
      />
      <span className="text-muted-foreground relative tabular-nums">{row.rank}.</span>
      <Avatar
        name={row.avatar || row.nickname}
        size="1.75em"
        remote={row.remote ? t('control.remote') : undefined}
      />
      <span className="relative min-w-0 flex-1 truncate text-left" title={row.nickname}>
        {row.nickname}
      </span>
      <span data-score className="relative tabular-nums">
        {row.score}
      </span>
    </li>
  );
}

/** Where each of the top three stands on its row: the leader in the middle, raised. */
const LEADER_PLACE: Record<number, string> = {
  1: 'col-start-2 pb-[1.2em] bg-podium-1',
  2: 'col-start-1 bg-podium-2',
  3: 'col-start-3 bg-podium-3',
};

/**
 * The projection's standings between two questions (SPECIFICATIONS-LIVE §11.2): the top
 * three apart, then the next ones as rows, down to the `max`th at most and as many as
 * the screen's height holds — a row is never cut. A wide screen that cannot hold them in
 * one column lays them in two, read down then across. It takes the height its parent gives.
 */
export function StandingsBoard({
  rows,
  max = 10,
  track,
}: {
  rows: LeaderboardRow[];
  max?: number;
  /** Which standings these are, for the players to move from their previous place. */
  track?: string;
}) {
  const { t } = useTranslation('live');
  const shown = rows.slice(0, max);
  const leaders = shown.slice(0, 3);
  const ref = useRef<HTMLDivElement>(null);
  const { fit, columns } = useRowsThatFit(ref, shown.length - leaders.length);
  const listed = shown.slice(3, 3 + fit);
  const topScore = Math.max(0, ...shown.map((r) => r.score));
  useStandingsMotion(ref, [...leaders, ...listed], track);
  return (
    <div
      ref={ref}
      data-motion="own"
      className="qd-standings flex min-h-0 w-full flex-1 flex-col items-center justify-center gap-[1em]"
    >
      <ol className="qd-standings-top grid w-full max-w-[36em] shrink-0 grid-cols-3 items-end gap-[0.75em]">
        {leaders.map((r) => (
          <li
            key={r.nickname}
            data-row={r.nickname}
            data-rank={r.rank}
            data-place="top"
            className={cn(
              'qd-standings-leader row-start-1 flex min-w-0 flex-col items-center gap-[0.2em] rounded-[0.6em] px-[0.6em] pt-[0.5em] pb-[0.5em] text-white shadow-lg [text-shadow:none]',
              BACKDROP_EDGE,
              LEADER_PLACE[r.rank],
            )}
          >
            <span className="text-[1.2em] leading-none font-bold tabular-nums">{r.rank}</span>
            <Avatar
              name={r.avatar || r.nickname}
              size={r.rank === 1 ? '3.25em' : '2.5em'}
              remote={r.remote ? t('control.remote') : undefined}
            />
            <span className="max-w-full truncate font-semibold" title={r.nickname}>
              {r.nickname}
            </span>
            <span data-score className="text-[1.1em] leading-tight font-bold tabular-nums">
              {r.score}
            </span>
          </li>
        ))}
      </ol>
      {listed.length ? (
        <ol
          data-columns={columns}
          className={cn('qd-leaderboard grid w-full grid-flow-col gap-[0.4em]', BACKDROP_PANEL)}
          style={{
            gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))`,
            gridTemplateRows: `repeat(${Math.ceil(listed.length / columns)}, auto)`,
          }}
        >
          {listed.map((r) => (
            <StandingsRow key={r.nickname} row={r} topScore={topScore} me={false} />
          ))}
        </ol>
      ) : null}
    </div>
  );
}

/**
 * How many of `count` rows the box's list (`.qd-leaderboard`) has the height for, under
 * the box's other children, and in how many columns: all of them in one until the box is
 * laid out; then two (`maxColumns`) when one column does not hold them and the box is wider
 * than tall.
 */
function useRowsThatFit(ref: RefObject<HTMLElement | null>, count: number, maxColumns = 2) {
  const [layout, setLayout] = useState({ fit: count, columns: 1 });
  // A row's size, kept for when none is shown to measure.
  const size = useRef({ row: 0, gap: 0, chrome: 0 });
  useLayoutEffect(() => {
    const box = ref.current;
    const all = { fit: count, columns: 1 };
    if (!box || typeof ResizeObserver === 'undefined') return setLayout(all);
    const measure = () => {
      const list = box.querySelector<HTMLElement>(':scope > .qd-leaderboard');
      const items = list ? list.querySelectorAll<HTMLElement>('[data-row]') : [];
      if (list && items.length) {
        const row = items[0].offsetHeight;
        const gap = parseFloat(getComputedStyle(list).rowGap) || 0;
        const lines = Math.ceil(items.length / (Number(list.dataset.columns) || 1));
        const chrome = list.offsetHeight - lines * row - (lines - 1) * gap;
        size.current = { row, gap, chrome };
      }
      const { row, gap, chrome } = size.current;
      if (!row) return setLayout(all);
      const boxGap = parseFloat(getComputedStyle(box).rowGap) || 0;
      const above = Array.from(box.children)
        .filter((child) => child !== list)
        .reduce((sum, child) => sum + (child as HTMLElement).offsetHeight + boxGap, 0);
      const room = box.clientHeight - above - chrome;
      const lines = Math.max(0, Math.floor((room + gap) / (row + gap)));
      const columns = lines < count && box.clientWidth > box.clientHeight ? maxColumns : 1;
      const fit = Math.min(count, lines * columns);
      setLayout((was) => (was.fit === fit && was.columns === columns ? was : { fit, columns }));
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(box);
    return () => observer.disconnect();
  }, [ref, count, maxColumns]);
  return { fit: Math.min(layout.fit, count), columns: layout.columns };
}

/** Podium top 3 (participant + projeté, §5.5). */
export function Podium({ rows }: { rows: LeaderboardRow[] }) {
  const { t } = useTranslation('live');
  const order = [rows[1], rows[0], rows[2]]; // 2 · 1 · 3
  const heights = ['h-[6em]', 'h-[8em]', 'h-[5em]'];
  const ref = useRef<HTMLDivElement>(null);
  usePodiumMotion(ref, rows.map((r) => r.nickname).join('|'));
  return (
    <div
      ref={ref}
      data-motion="own"
      className="qd-podium flex items-end justify-center gap-[0.75em]"
    >
      {order.map((r, i) =>
        r ? (
          <div
            key={r.rank}
            data-rank={r.rank}
            data-podium-step={r.rank}
            className="qd-podium-step flex w-[6em] flex-col items-center gap-[0.25em]"
          >
            <span data-podium-who>
              <Avatar
                name={r.avatar || r.nickname}
                size="3em"
                remote={r.remote ? t('control.remote') : undefined}
              />
            </span>
            <span data-podium-who className="max-w-full truncate font-semibold" title={r.nickname}>
              {r.nickname}
            </span>
            <span data-podium-who className="text-muted-foreground text-[0.875em] tabular-nums">
              {r.score}
            </span>
            <div
              data-podium-block
              className={cn(
                'flex w-full items-start justify-center rounded-t-[0.5em] pt-[0.5em] text-[1.5em] font-bold text-white [text-shadow:none]',
                BACKDROP_EDGE,
                heights[i],
                r.rank === 1 ? 'bg-podium-1' : r.rank === 2 ? 'bg-podium-2' : 'bg-podium-3',
              )}
            >
              {r.rank}
            </div>
          </div>
        ) : (
          <div key={`empty-${i}`} className="w-[6em]" />
        ),
      )}
    </div>
  );
}

/**
 * Shown over a live page while its connection is down: what it shows may be out
 * of date until it is back (the session reconnects by itself).
 */
export function ConnectionLost({ lost }: { lost: boolean }) {
  const { t } = useTranslation('live');
  if (!lost) return null;
  return (
    <p
      role="status"
      className="qd-connection-lost bg-destructive text-destructive-foreground fixed inset-x-0 top-2 z-50 mx-auto w-fit rounded-md px-3 py-1.5 text-sm font-medium shadow"
    >
      {t('errors.connectionLost')}
    </p>
  );
}
