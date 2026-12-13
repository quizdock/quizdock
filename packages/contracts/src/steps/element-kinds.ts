import type { Anchor } from './anchors';
import { Registry, type Described } from './registry';
import { firstBroken, type ElementKindName, type RuleName, type StepFacts } from './rules';

/**
 * Element kinds (SPECIFICATIONS-STEP-MODEL §4): what a step may carry besides its
 * answers, each said once — its channels, its place in time, what it needs, what goes
 * with it, who triggers it and who sees it.
 */
export interface ElementKindDescriptor extends Described {
  name: ElementKindName;
  /** The steps it goes on. */
  steps: readonly StepFacts['step'][];
  /** What it shows, what it plays: one element, drawn once over the channels it has. */
  channels: readonly ('visual' | 'audio')[];
  /** Where it starts: a phase of the step (or, later, another element), plus its offset. */
  anchor: Anchor;
  /** The rules a step must keep for it, in the order their refusal is said. */
  needs: readonly RuleName[];
  /**
   * One per step: how a second one is refused, by kind of step. Absent when a rule of
   * `needs` already says it (one visual).
   */
  once?: Partial<Record<StepFacts['step'], string>>;
  /** A second one is said before its needs (a sound: "one sound already" first). */
  onceFirst?: boolean;
  /** Its own parts: they go with it (a picture's reveal, the 50:50's struck marks). */
  parts: readonly string[];
  /** The layout zone it goes to. */
  zone: 'media' | 'overlay' | 'answers' | 'explanation';
  /** It costs the answers given after it part of their points. */
  penalty: boolean;
  /** The host's hints switch turns it off. */
  hint: boolean;
  /** Who sets it off: its anchor, the host's hand, or each participant asking. */
  trigger: 'scheduled' | 'host' | 'participant';
  /** Who sees it: the whole room, or the participant alone. */
  audience: 'room' | 'participant';
}

export const elementKinds = new Registry<ElementKindDescriptor>('element kind');

const builtIn = (
  d: Omit<ElementKindDescriptor, 'id' | 'trigger' | 'audience' | 'penalty' | 'hint' | 'parts'> &
    Partial<Pick<ElementKindDescriptor, 'penalty' | 'hint' | 'parts'>>,
) =>
  elementKinds.register({
    penalty: false,
    hint: false,
    parts: [],
    trigger: 'scheduled',
    audience: 'room',
    ...d,
    id: `quizdock.${d.name}`,
  });

builtIn({
  name: 'image',
  steps: ['question', 'slide'],
  channels: ['visual'],
  anchor: { phase: 'start' },
  needs: ['mediaZone', 'oneVisual'],
  parts: ['reveal'],
  zone: 'media',
});
builtIn({
  name: 'video',
  steps: ['question', 'slide'],
  channels: ['visual', 'audio'],
  anchor: { phase: 'start' },
  needs: ['mediaZone', 'oneVisual', 'videoWithoutSound'],
  zone: 'media',
});
builtIn({
  name: 'audio',
  steps: ['question', 'slide'],
  channels: ['audio'],
  anchor: { phase: 'start' },
  needs: ['audioChannelFree'],
  once: { question: 'refused.oneAudio', slide: 'refused.oneSlideAudio' },
  onceFirst: true,
  zone: 'media',
});
builtIn({
  name: 'reveal',
  steps: ['question'],
  channels: ['visual'],
  anchor: { phase: 'answersOpen' },
  needs: ['revealNeedsImage'],
  once: { question: 'refused.oneReveal' },
  zone: 'media',
});
builtIn({
  name: 'hint',
  steps: ['question'],
  channels: ['visual', 'audio'],
  anchor: { phase: 'answersOpen' },
  needs: [],
  once: { question: 'refused.oneHint' },
  zone: 'overlay',
  penalty: true,
  hint: true,
});
builtIn({
  name: 'fifty',
  steps: ['question'],
  channels: ['visual'],
  anchor: { phase: 'answersOpen' },
  needs: ['fiftyType'],
  once: { question: 'refused.oneFifty' },
  parts: ['struck'],
  zone: 'answers',
  penalty: true,
  hint: true,
});
builtIn({
  name: 'explanation',
  steps: ['question'],
  channels: ['visual'],
  anchor: { phase: 'answerShown' },
  needs: ['graded'],
  once: { question: 'refused.oneExplanation' },
  zone: 'explanation',
});

/** The 50:50's last need, read once it is the only one left: a wrong option to keep. */
const AFTER_ONCE: Partial<Record<ElementKindName, readonly RuleName[]>> = {
  fifty: ['fiftyWrongOptions'],
};

/**
 * Why a step refuses another element of a kind, as the + modal says it (a key under
 * the editor's `timeline`), or null when it takes it. The kind's needs first, then one of it
 * already there, then what only matters once it could be added.
 */
export function elementRefusal(kind: ElementKindName, facts: StepFacts): string | null {
  const d = elementKinds.get(kind);
  if (!d || !d.steps.includes(facts.step)) return 'refused.unavailable';
  const again =
    d.once && facts.elements.has(kind) ? (d.once[facts.step] ?? 'refused.unavailable') : null;
  if (again && d.onceFirst) return again;
  const broken = firstBroken(d.needs, facts);
  if (broken) return broken.refusal[facts.step] ?? 'refused.unavailable';
  if (again) return again;
  const late = firstBroken(AFTER_ONCE[kind] ?? [], facts);
  return late ? (late.refusal[facts.step] ?? 'refused.unavailable') : null;
}

/** Whether a step keeps an element of a kind it carries: its needs still met. */
export function elementAllowed(kind: ElementKindName, facts: StepFacts): boolean {
  const d = elementKinds.get(kind);
  if (!d || !d.steps.includes(facts.step)) return false;
  // Its own presence is not held against it.
  const others = new Set(facts.elements);
  others.delete(kind);
  return firstBroken(d.needs, { ...facts, elements: others }) === null;
}
