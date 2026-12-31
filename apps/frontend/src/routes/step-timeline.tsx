import {
  ChevronDown,
  Clock,
  Eraser,
  Eye,
  GanttChart,
  LayoutTemplate,
  List,
  Plus,
  RotateCcw,
  Volume2,
} from 'lucide-react';
import { PANE, PANE_HEAD, PANE_TITLE } from '@/components/ui/pane';
import { createPortal } from 'react-dom';
import { useStepLayout } from './step-layout';
import { type CSSProperties, type MouseEvent, type ReactNode, useEffect, useState } from 'react';
import { type TFunction } from 'i18next';
import { useTranslation } from 'react-i18next';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { MenuItem } from '@/components/ui/menu-item';
import { Popover } from '@/components/ui/popover';
import { Tooltip } from '@/components/ui/tooltip';
import { drawerOf, elementKindUi } from '@/steps/element-kind-ui';
import { cn } from '@/lib/utils';
import type { StepView } from '@quiz-dock/contracts';
import { mediaControllerDescribe } from '../api/generated/media/media';
import type { StepTimeline as Model, TimelineElement, TimelinePhase } from './step-timeline-model';
import { formatSeconds } from '@/lib/format';

/** Heights of the rows, in px: the elements are laid over them. */
const ROW = { time: 18, channel: 26, gap: 3 } as const;
/** How much lower an element sits over the one it collides with. */
const LOWERED = 8;
const VISUAL = 'var(--timeline-visual)';
const AUDIO = 'var(--timeline-audio)';
const mix = (color: string, percent: number) =>
  `color-mix(in oklab, ${color} ${percent}%, var(--card))`;
const round = (s: number) => Math.round(s);

/** What the drawer shows: the step's own settings, or one of its elements (one of each kind). */
export type TimelineSelection = 'time' | TimelineElement['kind'];

/**
 * Where the preview stands on the step (a question's moment), and how a click on the
 * timeline moves it: the timeline and the preview show the same instant.
 */
export interface TimelinePlayhead {
  atS: number;
  /** A click on the ruler or on an empty stretch of a row: the preview goes there. */
  onSeek: (s: number) => void;
}

/** The timeline as an editor: its elements and its time row open the drawer. */
export interface TimelineEditing {
  selected: TimelineSelection | null;
  onSelect: (selection: TimelineSelection) => void;
  onAdd: () => void;
  /** Takes every element away; absent while there is none. */
  onClear: (() => void) | null;
  /**
   * Back to the step type's defaults (no media, its duration, its flow); absent while it
   * is there. `type` names it, `seconds` is its duration.
   */
  reset?: { type: string; seconds: number; run: () => void } | null;
  /** The ready-made layouts; `refused` says why they do not apply yet. */
  layout?: { open: () => void; refused: string | null };
  /** Timeline or list, the account's choice: the same elements, the same panel. */
  view?: { value: StepView; onChange: (view: StepView) => void };
}

/**
 * The step's timeline (SPECIFICATIONS-QUESTION-TIMELINE): one row per channel — time,
 * picture, sound — and each element drawn once over the channels it has. With `edit`,
 * it is where the step's media are added, picked and taken away.
 */
export function StepTimeline({
  model,
  edit,
  playhead,
  fill = false,
}: {
  model: Model;
  edit?: TimelineEditing;
  playhead?: TimelinePlayhead;
  /** Its rows grow into the height left under it in its column (`data-step-centre`). */
  fill?: boolean;
}) {
  const { t } = useTranslation('editor');
  const T = model.totalS;
  const channel = useChannelHeight(fill);
  const { tools } = useStepLayout();
  const pct = (s: number) => `${(Math.min(s, T) / T) * 100}%`;
  const stretched = model.actualS !== null && model.actualS > model.minimumS;
  const [confirmClear, setConfirmClear] = useState(false);
  // A reveal the host ends by hand: the step's length is known up to it.
  const knownEnd = model.phases.find((p) => p.kind === 'answerManual')?.from;
  const conflicts = model.elements.filter((e) => e.conflict);
  const [confirmReset, setConfirmReset] = useState(false);

  // A click at x over a row's width: the instant under it.
  const seek = playhead
    ? (e: MouseEvent<HTMLElement>) => {
        if (e.target !== e.currentTarget) return;
        const box = e.currentTarget.getBoundingClientRect();
        if (box.width > 0) playhead.onSeek(((e.clientX - box.left) / box.width) * T);
      }
    : undefined;

  let ticks: number[] = [];
  const step = T > 60 ? 10 : 5;
  for (let s = 0; s <= T - 3; s += step) ticks.push(s);
  ticks = [...ticks, T];

  return (
    <section
      aria-label={t('timeline.legend')}
      className={cn('flex flex-col gap-1', fill && cn(PANE, 'min-h-0 flex-1 gap-2 pb-3'))}
    >
      <div
        className={cn(
          'flex items-center gap-1.5 text-xs tabular-nums',
          fill && cn(PANE_HEAD, 'gap-1.5'),
        )}
      >
        <span
          className={cn(
            'mr-1',
            fill
              ? PANE_TITLE
              : 'text-muted-foreground font-semibold tracking-wider uppercase max-[23rem]:sr-only',
            // The smallest phones have no room for the name alone; they keep it where it is a menu.
            edit?.view && 'max-[23rem]:not-sr-only',
          )}
        >
          {edit?.view ? <ViewMenu view={edit.view} /> : t('timeline.legend')}
        </span>
        <Chip
          onClick={edit ? () => edit.onSelect('time') : undefined}
          tone={stretched ? 'warning' : undefined}
          tip={
            model.actualS === null
              ? t('timeline.phase.manual')
              : stretched
                ? t('timeline.stretched', { minimum: model.minimumS, actual: model.actualS })
                : t('timeline.minimum', { seconds: model.minimumS })
          }
        >
          {model.actualS === null
            ? t('timeline.manualShort')
            : stretched
              ? `${formatSeconds(model.minimumS)} → ${formatSeconds(model.actualS)}`
              : formatSeconds(model.minimumS)}
        </Chip>
        {conflicts.length > 0 ? (
          <Chip
            tone="warning"
            tip={t('timeline.conflictTip')}
            onClick={edit ? () => edit.onSelect(conflicts[0].kind) : undefined}
          >
            {t('timeline.conflicts', { n: conflicts.length })}
          </Chip>
        ) : null}
        {knownEnd === undefined ? (
          <Chip tip={t('timeline.total', { seconds: round(T) })}>{formatSeconds(round(T))}</Chip>
        ) : (
          <Chip tip={t('timeline.totalOpen', { seconds: round(knownEnd) })}>
            {`${formatSeconds(round(knownEnd))} + ${t('timeline.manualShort')}`}
          </Chip>
        )}
        {edit ? (
          <span className="ml-auto flex min-w-0 items-center gap-0.5">
            {edit.layout ? (
              <Tool
                icon={<LayoutTemplate />}
                label={edit.layout.refused ?? t('timeline.layout')}
                disabled={edit.layout.refused !== null}
                onClick={edit.layout.open}
              />
            ) : null}
            {edit.reset && !tools ? (
              <Tool
                icon={<RotateCcw />}
                label={t('timeline.reset', { type: edit.reset.type })}
                onClick={() => setConfirmReset(true)}
              />
            ) : null}
            {edit.onClear && !tools ? (
              <Tool
                icon={<Eraser />}
                label={t('timeline.clear')}
                onClick={() => setConfirmClear(true)}
              />
            ) : null}
            {tools ? null : (
              <Tool
                icon={<Plus />}
                label={t('timeline.addShort')}
                tip={t('timeline.add')}
                onClick={edit.onAdd}
                accent
                labelled
              />
            )}
          </span>
        ) : null}
      </div>

      {edit?.view?.value === 'list' ? (
        <div className={cn(fill && 'px-3')}>
          <StepList model={model} edit={edit} />
        </div>
      ) : (
        <div
          ref={channel.ref}
          className={cn(
            'relative isolate grid grid-cols-[22px_1fr] gap-x-1 select-none',
            fill && 'px-3',
          )}
        >
          <span />
          <div
            data-timeline-ruler
            className={cn('relative h-3.5', playhead && 'cursor-pointer')}
            onClick={seek}
          >
            {ticks.map((s, i) => (
              <span
                key={s}
                className={cn(
                  'text-muted-foreground absolute top-0 text-[10px] whitespace-nowrap',
                  i === 0 ? '' : i === ticks.length - 1 ? '-translate-x-full' : '-translate-x-1/2',
                )}
                style={{ left: pct(s) }}
              >
                {i === ticks.length - 1 ? formatSeconds(round(s)) : s}
              </span>
            ))}
          </div>

          <Row color="var(--timeline-time)" icon={<Clock />} tip={t('timeline.timeRow')}>
            {/* The mouse's way to the step's settings; the keyboard's is the duration chip. */}
            <div
              className={cn(
                'relative overflow-hidden',
                edit && 'cursor-pointer',
                edit?.selected === 'time' && 'ring-ring rounded-sm ring-2',
              )}
              style={{ height: ROW.time }}
              onClick={edit ? () => edit.onSelect('time') : undefined}
            >
              {model.phases.map((p) => (
                <Phase key={p.kind + p.from} phase={p} pct={pct} />
              ))}
            </div>
          </Row>
          <div className="col-span-2" style={{ height: ROW.gap }} />
          <Row color={VISUAL} icon={<Eye />} tip={t('timeline.visualRow')}>
            <div style={{ height: channel.height }} />
          </Row>
          <div className="col-span-2" style={{ height: ROW.gap }} />
          <Row color={AUDIO} icon={<Volume2 />} tip={t('timeline.audioRow')}>
            <div className="relative" style={{ height: channel.height }}>
              {/* The elements, laid over both channel rows from here; between them, a click
                  moves the playhead. */}
              <div
                className={cn('absolute inset-x-0', playhead && 'cursor-pointer')}
                style={{ bottom: 0, height: channel.height * 2 + ROW.gap }}
                onClick={seek}
              >
                {model.elements.map((e, i) => (
                  <Element
                    key={e.kind + i}
                    element={e}
                    pct={pct}
                    z={i + 1}
                    selected={edit?.selected === e.kind}
                    rowHeight={channel.height}
                    onSelect={edit ? () => edit.onSelect(e.kind) : undefined}
                  />
                ))}
              </div>
            </div>
          </Row>
          {/* The answers' opening and closing: plain lines across the rows, nothing written. */}
          <div
            className="pointer-events-none absolute inset-y-0 right-0 left-[26px] z-20 mt-3.5"
            aria-hidden
          >
            {model.milestones.map((s) => (
              <span
                key={s}
                data-milestone={s}
                className="border-destructive/50 absolute inset-y-0 border-l-[1.5px] border-dashed"
                style={{ left: pct(s) }}
              />
            ))}
          </div>
          {playhead ? (
            // The instant the preview shows: a line across the rows, its head on the ruler.
            <div
              className="pointer-events-none absolute inset-y-0 right-0 left-[26px] z-30"
              aria-hidden
            >
              <span
                data-playhead={playhead.atS}
                className="bg-primary absolute inset-y-0 w-0.5 -translate-x-1/2 transition-[left]"
                style={{ left: pct(playhead.atS) }}
              >
                <span className="border-t-primary absolute -top-px left-1/2 -translate-x-1/2 border-x-[5px] border-t-[6px] border-x-transparent" />
              </span>
            </div>
          ) : null}
        </div>
      )}
      {edit?.reset ? (
        <ConfirmDialog
          open={confirmReset}
          title={t('timeline.resetConfirm.title', { type: edit.reset.type })}
          description={t('timeline.resetConfirm.description', { seconds: edit.reset.seconds })}
          confirmLabel={t('timeline.resetConfirm.confirm')}
          onCancel={() => setConfirmReset(false)}
          onConfirm={() => {
            setConfirmReset(false);
            edit.reset?.run();
          }}
        />
      ) : null}
      {/* In columns, the actions on all the elements stand on the preview's head, on the
          right: back to the type's defaults, clear all, add one. */}
      {edit && tools
        ? createPortal(
            <>
              {edit.reset ? (
                <Tool
                  icon={<RotateCcw />}
                  label={t('timeline.resetConfirm.confirm')}
                  tip={t('timeline.reset', { type: edit.reset.type })}
                  onClick={() => setConfirmReset(true)}
                  labelled
                />
              ) : null}
              {edit.onClear ? (
                <Tool
                  icon={<Eraser />}
                  label={t('timeline.clearAll')}
                  tip={t('timeline.clear')}
                  onClick={() => setConfirmClear(true)}
                  labelled
                />
              ) : null}
              <Tool
                icon={<Plus />}
                label={t('timeline.addShort')}
                tip={t('timeline.add')}
                onClick={edit.onAdd}
                accent
                labelled
              />
            </>,
            tools,
          )
        : null}
      {edit?.onClear ? (
        <ConfirmDialog
          open={confirmClear}
          title={t('timeline.clearConfirm.title')}
          description={t('timeline.clearConfirm.description')}
          confirmLabel={t('timeline.clearConfirm.confirm')}
          destructive
          onCancel={() => setConfirmClear(false)}
          onConfirm={() => {
            setConfirmClear(false);
            edit.onClear?.();
          }}
        />
      ) : null}
    </section>
  );
}

/** How tall a channel row grows at most (px), filling its column. */
const CHANNEL_MAX = 96;

/**
 * A channel row's height: its own, or, filling its column, what the column leaves under
 * the timeline's top, shared by its two channel rows (between their own and `CHANNEL_MAX`).
 */
function useChannelHeight(fill: boolean) {
  const [grid, setGrid] = useState<HTMLDivElement | null>(null);
  const [height, setHeight] = useState<number>(ROW.channel);
  useEffect(() => {
    if (!fill || !grid) {
      setHeight(ROW.channel);
      return;
    }
    const column = grid.closest<HTMLElement>('[data-step-centre]');
    if (!column) return;
    const measure = () => {
      // The column's padding, and the timeline's pane: its own padding and border.
      const below = (parseFloat(getComputedStyle(column).paddingBottom) || 0) + 13;
      const room = column.getBoundingClientRect().bottom - below - grid.getBoundingClientRect().top;
      // The ruler and the time row keep their height; the gaps too.
      const share = (room - 14 - ROW.time - 2 * ROW.gap) / 2;
      setHeight(Math.round(Math.max(ROW.channel, Math.min(CHANNEL_MAX, share))));
    };
    measure();
    // No observer (an old browser, a test's DOM): measured once.
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(measure);
    observer.observe(column);
    for (const child of column.children) observer.observe(child);
    return () => observer.disconnect();
  }, [fill, grid]);
  return { ref: setGrid, height };
}

function Chip({
  children,
  tip,
  tone,
  onClick,
}: {
  children: ReactNode;
  tip: string;
  tone?: 'warning';
  onClick?: () => void;
}) {
  const className = cn(
    'rounded-full border px-2 py-px whitespace-nowrap',
    tone === 'warning' && 'border-warning text-warning-text',
    onClick && 'hover:bg-accent',
  );
  return (
    <Tooltip label={tip}>
      {onClick ? (
        <button type="button" aria-label={tip} className={className} onClick={onClick}>
          {children}
        </button>
      ) : (
        <span tabIndex={0} className={className}>
          {children}
        </span>
      )}
    </Tooltip>
  );
}

const VIEWS = { timeline: GanttChart, list: List } as const;
type View = keyof typeof VIEWS;

/** The section's name, a menu of what it is seen as: apart from the tools, which change the step. */
function ViewMenu({ view }: { view: { value: View; onChange: (view: View) => void } }) {
  const { t } = useTranslation(['editor', 'common']);
  const nameOf = (v: View) => (v === 'list' ? t('common:list') : t('timeline.view.timeline'));
  const name = nameOf(view.value);
  return (
    <Popover
      trigger={({ open, toggle }) => (
        <button
          type="button"
          aria-label={`${t('common:view')} – ${name}`}
          aria-expanded={open}
          onClick={toggle}
          className="hover:text-foreground focus-visible:ring-ring -ml-1 flex items-center gap-1 rounded px-1 py-1 [font:inherit] tracking-[inherit] [text-transform:inherit] focus-visible:ring-2 focus-visible:outline-none"
        >
          {name}
          <ChevronDown className="text-muted-foreground size-3.5" aria-hidden />
        </button>
      )}
    >
      {(close) => (
        <div className="flex min-w-36 flex-col">
          {(Object.keys(VIEWS) as View[]).map((v) => {
            const Icon = VIEWS[v];
            return (
              <MenuItem
                key={v}
                pressed={v === view.value}
                onClick={() => {
                  close();
                  view.onChange(v);
                }}
              >
                <Icon className="size-4" aria-hidden />
                {nameOf(v)}
              </MenuItem>
            );
          })}
        </div>
      )}
    </Popover>
  );
}

function Tool({
  icon,
  label,
  disabled = false,
  accent = false,
  labelled = false,
  tip,
  onClick,
}: {
  icon: ReactNode;
  label: string;
  /** Labelled, what its short label stands for: its tooltip and its name. */
  tip?: string;
  /** Still in sight and focusable, its tooltip saying why. */
  disabled?: boolean;
  /** The timeline's main action: in the accent colour. */
  accent?: boolean;
  /** Its label written beside its icon, rather than in a tooltip. */
  labelled?: boolean;
  onClick: () => void;
}) {
  const button = (
    <button
      type="button"
      aria-label={labelled ? tip : label}
      aria-disabled={disabled || undefined}
      className={cn(
        'text-muted-foreground hover:bg-accent hover:text-foreground focus-visible:ring-ring grid h-6 place-items-center rounded focus-visible:ring-2 focus-visible:outline-none [&_svg]:size-4',
        labelled
          ? 'flex min-w-0 items-center gap-1 px-2 text-xs font-medium whitespace-nowrap [&_svg]:shrink-0'
          : 'size-6 shrink-0',
        disabled && 'cursor-not-allowed opacity-50 hover:bg-transparent',
        accent &&
          'bg-primary text-primary-foreground hover:bg-primary/90 hover:text-primary-foreground ml-0.5',
      )}
      onClick={disabled ? undefined : onClick}
    >
      {icon}
      {/* One word, cut where a narrow screen has no room for it: its name says the whole. On the
          preview's head, the secondary ones give theirs up first, the main action never. */}
      {labelled ? (
        <span className={cn('truncate', !accent && '@max-[30rem]/preview:hidden')}>{label}</span>
      ) : null}
    </button>
  );
  return labelled && !tip ? (
    button
  ) : (
    <Tooltip label={tip ?? label} className={labelled ? 'min-w-0' : 'shrink-0'}>
      {button}
    </Tooltip>
  );
}

/** A channel's row: its colour behind the icon and the lane alike. */
function Row({
  color,
  icon,
  tip,
  children,
}: {
  color: string;
  icon: ReactNode;
  tip: string;
  children: ReactNode;
}) {
  return (
    <div
      className="col-span-2 grid grid-cols-[22px_1fr] items-center gap-x-1 rounded"
      style={{ background: mix(color, 9) }}
    >
      <Tooltip label={tip} className="justify-center">
        <span
          tabIndex={0}
          role="img"
          aria-label={tip}
          className="grid size-[22px] place-items-center [&_svg]:size-3.5"
          style={{ color }}
        >
          {icon}
        </span>
      </Tooltip>
      {children}
    </div>
  );
}

function Phase({ phase, pct }: { phase: TimelinePhase; pct: (s: number) => string }) {
  const { t } = useTranslation('editor');
  const len = round(phase.to - phase.from);
  const color = 'var(--timeline-time)';
  const background =
    phase.kind === 'stretch'
      ? `repeating-linear-gradient(135deg, ${mix(color, 40)} 0 5px, transparent 5px 10px)`
      : phase.kind === 'answerManual'
        ? // No end of its own: it fades out.
          `linear-gradient(90deg, ${mix(color, 28)}, transparent)`
        : mix(
            color,
            phase.kind === 'answers' || phase.kind === 'display'
              ? 40
              : phase.kind === 'answer'
                ? 28
                : 20,
          );
  const text =
    phase.kind === 'answers' || phase.kind === 'display' || phase.kind === 'answer'
      ? formatSeconds(len)
      : phase.kind === 'stretch'
        ? `+${len}`
        : phase.kind === 'manual' || phase.kind === 'answerManual'
          ? t('timeline.manualShort')
          : '';
  return (
    <Tooltip
      label={t(`timeline.phase.${phase.kind}`, { seconds: len })}
      className="absolute inset-y-0"
      style={{ left: pct(phase.from), width: pct(phase.to - phase.from) }}
    >
      <span
        tabIndex={0}
        className={cn(
          'flex size-full items-center overflow-hidden px-1 text-[11px] whitespace-nowrap',
          phase.kind === 'stretch' && 'text-warning-text',
          (phase.kind === 'answer' || phase.kind === 'answerManual') && 'italic',
          phase.kind === 'tail' && 'border-l border-dashed',
          phase.kind === 'manual' && 'border-r-2 border-dashed',
        )}
        style={{ background, borderColor: color }}
      >
        {text}
      </span>
    </Tooltip>
  );
}

function Element({
  element: e,
  pct,
  z,
  selected,
  onSelect,
  rowHeight,
}: {
  element: TimelineElement;
  pct: (s: number) => string;
  z: number;
  selected: boolean;
  /** A channel row's height (px). */
  rowHeight: number;
  /** Absent, the element is only drawn. */
  onSelect?: () => void;
}) {
  const { t } = useTranslation('editor');
  const visual = e.visualTo !== null;
  const audio = e.audioTo !== null;
  const end = Math.max(e.visualTo ?? 0, e.audioTo ?? 0);
  const channelTop = rowHeight + ROW.gap;
  const top = (visual ? 0 : channelTop) + 2 + (e.lowered ? LOWERED : 0);
  const bottom = (audio ? channelTop + rowHeight : rowHeight) - 2;
  const height = bottom - top;
  // The split between the two rows, from the element's own top.
  const split = rowHeight + ROW.gap / 2 - top;
  // How its kind is drawn: light for what shows or happens, full for a media that plays.
  const ui = elementKindUi(e.kind);
  const { soft } = ui;
  const fill = (color: string) => (soft ? mix(color, 28) : color);
  const background = ui.fill
    ? ui.fill(visual ? VISUAL : AUDIO, mix)
    : visual && audio
      ? `linear-gradient(${fill(VISUAL)} 0 ${split}px, ${fill(AUDIO)} ${split}px)`
      : fill(visual ? VISUAL : AUDIO);
  const border = visual ? VISUAL : AUDIO;
  const { tip, label, Icon } = elementText(e, t);
  const style: CSSProperties = {
    left: pct(e.from),
    width: pct(end - e.from),
    top,
    height,
    zIndex: z,
  };
  return (
    <Tooltip label={tip} className="absolute" style={style}>
      <span
        tabIndex={0}
        role={onSelect ? 'button' : 'img'}
        aria-label={tip}
        aria-pressed={onSelect ? selected : undefined}
        onClick={onSelect}
        onKeyDown={
          onSelect
            ? (ev) => {
                if (ev.key !== 'Enter' && ev.key !== ' ') return;
                ev.preventDefault();
                onSelect();
              }
            : undefined
        }
        className={cn(
          'relative flex size-full flex-col overflow-hidden rounded text-[11px]',
          soft ? 'text-foreground' : 'text-background',
          e.lowered && 'shadow-[0_-1px_3px_rgb(0_0_0/0.3)]',
          onSelect &&
            'focus-visible:ring-ring cursor-pointer focus-visible:ring-2 focus-visible:outline-none',
          selected && 'ring-ring ring-2 ring-offset-1',
          // Its sound covers another's: flagged on it, never on the other (identify, not arbitrate).
          e.conflict && 'outline-warning outline-2 outline-offset-1 outline-dashed',
        )}
        style={{
          background,
          boxShadow: soft ? `inset 0 0 0 1px ${border}` : undefined,
        }}
      >
        <span
          className="flex min-w-0 items-center gap-1 px-1.5"
          style={{ height: visual ? Math.min(split, height) : height }}
        >
          <Icon className="size-3 shrink-0" aria-hidden />
          <span className="truncate">{label}</span>
          {!visual && e.peaks ? <Peaks peaks={e.peaks} /> : null}
        </span>
        {visual && audio ? (
          <span className="flex min-h-0 flex-1 items-center px-1.5">
            {e.peaks ? <Peaks peaks={e.peaks} /> : null}
          </span>
        ) : null}
      </span>
    </Tooltip>
  );
}

/** The sound's waveform, from the peaks the media library keeps. */
function Peaks({ peaks }: { peaks: number[] }) {
  const n = 80;
  const bars = Array.from({ length: n }, (_, i) => {
    const slice = peaks.slice(
      Math.floor((i * peaks.length) / n),
      Math.max(Math.floor(((i + 1) * peaks.length) / n), Math.floor((i * peaks.length) / n) + 1),
    );
    return slice.length ? Math.max(...slice) : 0;
  });
  return (
    <svg
      viewBox={`0 0 ${n * 3} 20`}
      preserveAspectRatio="none"
      className="h-3.5 min-w-0 flex-1 opacity-60"
      aria-hidden
    >
      {bars.map((v, i) => {
        const h = Math.max(0.12, v) * 20;
        return <rect key={i} x={i * 3} y={10 - h / 2} width={2} height={h} fill="currentColor" />;
      })}
    </svg>
  );
}

/** A media's length, as the library describes it; null while unknown. */
export function useAssetDurationMs(id: string | null): number | null {
  const [known, setKnown] = useState<{ id: string; ms: number | null } | null>(null);
  useEffect(() => {
    if (!id) return;
    let cancelled = false;
    void mediaControllerDescribe(id)
      .then(({ data }) => !cancelled && setKnown({ id, ms: data.durationMs ?? null }))
      .catch(() => undefined); // no length rather than a wrong one
    return () => {
      cancelled = true;
    };
  }, [id]);
  return id && known?.id === id ? known.ms : null;
}

/** What an element is called, in its tooltip and on its shape, and its icon: one wording for both views. */
function elementText(e: TimelineElement, t: TFunction<'editor'>) {
  const seconds = e.lengthS === null ? null : round(e.lengthS);
  const ui = elementKindUi(e.kind);
  const timed = { atS: round(e.from), seconds, loop: e.loop, sounds: e.audioTo !== null };
  const tip = ui.tip(timed, t);
  const label = ui.label ? ui.label(timed) : t(`timeline.label.${e.kind}`);
  return { tip, label, Icon: ui.icon, seconds };
}

/**
 * The accessible view of the same step (SPECIFICATIONS-QUESTION-TIMELINE §4): its flow,
 * then one row per element — channels, start, length, what it does, in words. Each row
 * opens the same panel as on the timeline: its button for the keyboard, the row for the mouse.
 */
function StepList({ model, edit }: { model: Model; edit: TimelineEditing }) {
  const { t } = useTranslation('editor');
  const stretch = model.phases.find((p) => p.kind === 'stretch');
  const end = (e: TimelineElement) => Math.max(e.visualTo ?? 0, e.audioTo ?? 0);
  const rows: {
    key: TimelineSelection;
    Icon: typeof Clock;
    color: string;
    name: string;
    channels: ('time' | 'visual' | 'audio')[];
    from: number;
    length: string;
    note: string;
  }[] = [
    {
      key: 'time',
      Icon: Clock,
      color: 'var(--timeline-time)',
      name: t('timeline.list.flow'),
      channels: ['time'],
      from: 0,
      length: formatSeconds(round(model.totalS)),
      note: model.phases
        .map((p) => t(`timeline.phase.${p.kind}`, { seconds: round(p.to - p.from) }))
        .join(' · '),
    },
    ...model.elements.map((e) => {
      const { tip, Icon, seconds } = elementText(e, t);
      // Only a sound stretches the question: the one still playing where the stretch ends
      // (a video's, an audio's, a hint's). What only shows until the end stretches nothing.
      const stretches = stretch && e.audioTo !== null && e.audioTo >= stretch.to - 0.01;
      return {
        // The reveal is the picture's: its row opens the picture's panel.
        key: e.kind,
        Icon,
        color: e.visualTo !== null ? VISUAL : AUDIO,
        name: t(`timeline.choice.${e.kind}`),
        channels: [
          ...(e.visualTo !== null ? (['visual'] as const) : []),
          ...(e.audioTo !== null ? (['audio'] as const) : []),
        ],
        from: e.from,
        length:
          seconds === null
            ? t('timeline.list.untilEnd', { seconds: round(end(e)) })
            : formatSeconds(seconds),
        note: stretches
          ? `${tip} · ${t('timeline.list.stretches', { seconds: round(stretch.to - stretch.from) })}`
          : tip,
      };
    }),
  ];
  const CHANNEL = {
    time: 'var(--timeline-time)',
    visual: VISUAL,
    audio: AUDIO,
  } as const;
  return (
    <table className="w-full border-collapse text-sm tabular-nums">
      <caption className="text-muted-foreground pb-1 text-left text-xs">
        {t('timeline.list.caption', {
          n: model.elements.length,
          // Up to the host's hand, when the step ends by it (the flow's row says so).
          total: round(model.phases.find((p) => p.kind === 'answerManual')?.from ?? model.totalS),
        })}
      </caption>
      <thead>
        <tr className="text-muted-foreground border-b text-left text-xs">
          <th className="px-2 py-1 font-medium">{t('timeline.list.element')}</th>
          <th className="px-2 py-1 font-medium">{t('timeline.list.channels')}</th>
          <th className="px-2 py-1 font-medium">{t('timeline.list.start')}</th>
          <th className="px-2 py-1 font-medium">{t('timeline.list.length')}</th>
          <th className="px-2 py-1 font-medium">{t('timeline.list.note')}</th>
          <th className="px-2 py-1">
            <span className="sr-only">{t('timeline.list.open')}</span>
          </th>
        </tr>
      </thead>
      <tbody>
        {rows.map((r) => {
          // A kind set in another's drawer opens that one (the reveal, its picture's).
          const opens = drawerOf(r.key);
          const selected = edit.selected === opens;
          return (
            <tr
              key={r.key}
              onClick={() => edit.onSelect(r.key)}
              className={cn(
                'hover:bg-accent cursor-pointer border-b',
                selected && 'bg-primary/10 hover:bg-primary/10',
              )}
            >
              <td className="px-2 py-1.5">
                <span className="flex items-center gap-1.5 font-medium">
                  <r.Icon className="size-3.5 shrink-0" style={{ color: r.color }} aria-hidden />
                  {r.name}
                </span>
              </td>
              <td className="px-2 py-1.5">
                <span className="flex gap-2">
                  {r.channels.map((c) => (
                    <span key={c} className="flex items-center gap-1 text-xs">
                      <span
                        className="size-2 rounded-[2px]"
                        style={{ background: CHANNEL[c] }}
                        aria-hidden
                      />
                      {t(`timeline.list.channel.${c}`)}
                    </span>
                  ))}
                </span>
              </td>
              <td className="px-2 py-1.5">{formatSeconds(round(r.from))}</td>
              <td className="px-2 py-1.5">{r.length}</td>
              <td className="px-2 py-1.5">{r.note}</td>
              <td className="px-2 py-1.5 text-right">
                <button
                  type="button"
                  aria-pressed={selected}
                  aria-label={t(
                    r.key === 'time' ? 'timeline.list.settingsNamed' : 'timeline.list.openNamed',
                    { name: r.name },
                  )}
                  className="hover:bg-accent focus-visible:ring-ring rounded-md border px-2 py-0.5 text-xs focus-visible:ring-2 focus-visible:outline-none"
                  onClick={(ev) => {
                    ev.stopPropagation();
                    edit.onSelect(r.key);
                  }}
                >
                  {t(r.key === 'time' ? 'timeline.list.settings' : 'timeline.list.open')}
                </button>
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}
