import { type ElementKindName } from '@quiz-dock/contracts';
import type { TFunction } from 'i18next';
import {
  CircleSlash2,
  Image as ImageIcon,
  Lightbulb,
  type LucideIcon,
  MessageCircle,
  Music,
  Puzzle,
  Sparkles,
  Video,
} from 'lucide-react';

/** What an element's wording reads of it, on its step's timeline. */
export interface TimedElement {
  /** When it starts, in whole seconds from the step's display. */
  atS: number;
  /** Its own length in whole seconds, when known. */
  seconds: number | null;
  loop?: boolean;
  /** It plays a sound. */
  sounds: boolean;
}

/**
 * How the screens show an element kind (SPECIFICATIONS-STEP-MODEL §4): what the kind's
 * descriptor in @quiz-dock/contracts cannot say, being the frontend's. A kind is added
 * here once; the timelines, the + of a step and the report read it, none tests its name.
 */
export interface ElementKindUi {
  icon: LucideIcon;
  /** Its colour where the kinds are listed (the + of a step's timeline). */
  color: string;
  /**
   * On the quiz's timeline: its colour there, and whether it is a moment, marked where
   * it starts, rather than a length. Absent: not drawn there.
   */
  mark?: { color: string; moment: boolean };
  /** On its step's timeline: light for what shows or happens, full for a media that plays. */
  soft: boolean;
  /** Its own fill there, from its channel's colour; without one, the channel's. */
  fill?: (channel: string, mix: (color: string, percent: number) => string) => string;
  /** What it does, in words: its tooltip, and its note in the list. */
  tip: (e: TimedElement, t: TFunction<'editor'>) => string;
  /** What its shape says; without one, its kind's short name. */
  label?: (e: TimedElement) => string;
  /** The drawer it is set in, when it is another kind's part (a reveal is its picture's). */
  drawer?: ElementKindName;
  /** Its column in a session's report: the key of its header (`sessions`). */
  report?: { header: 'detail.thHint' | 'detail.thFifty' };
}

const VISUAL = 'var(--timeline-visual)';
const AUDIO = 'var(--timeline-audio)';
const HELP = 'var(--warning)';
const EXPLANATION = 'var(--timeline-explanation)';

const BUILT_IN: Record<ElementKindName, ElementKindUi> = {
  image: {
    icon: ImageIcon,
    color: VISUAL,
    mark: { color: VISUAL, moment: false },
    soft: true,
    tip: (_e, t) => t('timeline.element.image'),
  },
  video: {
    icon: Video,
    color: VISUAL,
    mark: { color: VISUAL, moment: false },
    soft: false,
    tip: (e, t) =>
      e.loop
        ? t('timeline.element.videoLoop')
        : e.seconds === null
          ? t('timeline.element.unknown')
          : t(e.sounds ? 'timeline.element.video' : 'timeline.element.videoMuted', {
              seconds: e.seconds,
            }),
  },
  audio: {
    icon: Music,
    color: AUDIO,
    mark: { color: AUDIO, moment: false },
    soft: false,
    tip: (e, t) =>
      e.seconds === null
        ? t('timeline.element.unknown')
        : t('timeline.element.audio', { seconds: e.seconds }),
    // A sound's shape is its waveform: only its length is written on it.
    label: (e) => (e.seconds === null ? '' : `${e.seconds} s`),
  },
  reveal: {
    icon: Sparkles,
    color: 'var(--timeline-time)',
    soft: true,
    // Blurred to sharp: the picture's colour comes in along it.
    fill: (channel, mix) => `linear-gradient(90deg, ${mix(channel, 8)}, ${mix(channel, 55)})`,
    tip: (e, t) => t('timeline.element.reveal', { seconds: e.seconds }),
    // The reveal is the picture's: its panel holds it.
    drawer: 'image',
  },
  hint: {
    icon: Lightbulb,
    color: HELP,
    mark: { color: HELP, moment: true },
    soft: true,
    tip: (e, t) => t('timeline.element.hint', { seconds: e.atS }),
    report: { header: 'detail.thHint' },
  },
  fifty: {
    icon: CircleSlash2,
    color: HELP,
    mark: { color: HELP, moment: true },
    soft: true,
    tip: (e, t) => t('timeline.element.fifty', { seconds: e.atS }),
    report: { header: 'detail.thFifty' },
  },
  explanation: {
    icon: MessageCircle,
    color: EXPLANATION,
    mark: { color: EXPLANATION, moment: true },
    soft: true,
    tip: (_e, t) => t('timeline.element.explanation'),
  },
};

const registered = new Map<string, ElementKindUi>(Object.entries(BUILT_IN));

/** Adds how a kind is shown; a name already taken is refused, as in the kinds' registry. */
export function registerElementKindUi(name: string, ui: ElementKindUi): void {
  if (registered.has(name)) throw new Error(`element kind UI: "${name}" is already registered`);
  registered.set(name, ui);
}

/** A kind the screens were not told of: shown, plainly, never a crash. */
const UNKNOWN: ElementKindUi = {
  icon: Puzzle,
  color: 'var(--muted-foreground)',
  soft: true,
  tip: () => '',
  label: () => '',
};

/** The drawer a kind is set in: its own, or the one of the kind it is a part of. */
export function drawerOf<K extends string>(kind: K): K | ElementKindName {
  return elementKindUi(kind).drawer ?? kind;
}

/** How a kind is shown, by its name. */
export function elementKindUi(name: string): ElementKindUi {
  return registered.get(name) ?? UNKNOWN;
}
