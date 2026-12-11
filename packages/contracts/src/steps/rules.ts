import { capabilitiesOf, type Capabilities } from './step-types';

/**
 * Named rules (SPECIFICATIONS-STEP-MODEL §6, the *specification* pattern): each says
 * whether a step allows something, and how it is said when it does not. The schema, the
 * timeline's + modal and the layout modal read the same rules, so a refusal is written
 * once.
 */

/** The elements a step may carry today, by their public names. */
export type ElementKindName =
  | 'image'
  | 'video'
  | 'audio'
  | 'reveal'
  | 'explanation'
  | 'hint'
  | 'fifty';

/** What the rules read of a step. */
export interface StepFacts {
  step: 'question' | 'slide';
  /** The step type's public name (`single_choice`, `slide`…). */
  type: string;
  capabilities: Capabilities;
  /** The elements it carries. */
  elements: ReadonlySet<ElementKindName>;
  /** Its wrong options (a choice's), for the 50:50. */
  wrongOptions: number;
  /** A slide's video plays its own sound (the audio channel is taken). */
  videoSound: boolean;
}

export interface Rule {
  name: string;
  /** True when the step allows it. */
  test: (facts: StepFacts) => boolean;
  /**
   * How the editor says the refusal, by kind of step: a key under the editor's `timeline`,
   * the same for every screen that says it.
   */
  refusal: Partial<Record<StepFacts['step'], string>>;
}

const has = (f: StepFacts, kind: ElementKindName) => f.elements.has(kind);
const visual = (f: StepFacts) => has(f, 'image') || has(f, 'video');

const rule = (r: Rule) => r;

/** The named rules, by name. */
export const RULES = {
  /** The step has a media zone: an image choice's answers take the screen. */
  mediaZone: rule({
    name: 'mediaZone',
    test: (f) => !f.capabilities.mediaOptions,
    refusal: { question: 'refused.imageChoice' },
  }),
  /** One visual per step: a picture or a video. */
  oneVisual: rule({
    name: 'oneVisual',
    test: (f) => !visual(f),
    refusal: { question: 'refused.oneVisual', slide: 'refused.oneSlideVisual' },
  }),
  /** A question's video brings its sound: never with a sound of its own. */
  videoWithoutSound: rule({
    name: 'videoWithoutSound',
    test: (f) => f.step === 'slide' || !has(f, 'audio'),
    refusal: { question: 'refused.videoHasSound' },
  }),
  /** A sound needs the audio channel free: no video playing its own. */
  audioChannelFree: rule({
    name: 'audioChannelFree',
    test: (f) => !has(f, 'video') || (f.step === 'slide' && !f.videoSound),
    refusal: { question: 'refused.videoHasSound', slide: 'refused.slideVideoSound' },
  }),
  /** The progressive reveal is a picture's. */
  revealNeedsImage: rule({
    name: 'revealNeedsImage',
    test: (f) => has(f, 'image'),
    refusal: { question: 'refused.revealNeedsImage' },
  }),
  /** Explained with a right answer: a poll has none. */
  graded: rule({
    name: 'graded',
    test: (f) => f.capabilities.graded,
    refusal: { question: 'refused.pollExplanation' },
  }),
  /**
   * The 50:50 strikes options picked by a graded question, with room for a wrong one to
   * stay: a true or false has a single wrong answer.
   */
  fiftyType: rule({
    name: 'fiftyType',
    test: (f) =>
      f.capabilities.answerMode === 'pick' &&
      f.capabilities.graded &&
      (f.capabilities.fixedOptions === null || f.capabilities.fixedOptions > 2),
    refusal: { question: 'refused.fiftyType' },
  }),
  /** Two wrong options at least: one struck, one left. */
  fiftyWrongOptions: rule({
    name: 'fiftyWrongOptions',
    test: (f) => f.wrongOptions >= 2,
    refusal: { question: 'refused.fiftyOneWrong' },
  }),
  /** The media position needs a visual to place. */
  visualToPlace: rule({
    name: 'visualToPlace',
    test: (f) => visual(f),
    refusal: { question: 'layoutNeedsVisual', slide: 'layoutNeedsVisual' },
  }),
} as const satisfies Record<string, Rule>;

export type RuleName = keyof typeof RULES;

/** The facts of a step, from what any of its shapes (form, payload, row) says of it. */
export function stepFacts(s: {
  step: StepFacts['step'];
  type: string;
  multiSelect?: boolean;
  elements: Iterable<ElementKindName | false | null | undefined>;
  wrongOptions?: number;
  videoSound?: boolean;
}): StepFacts {
  return {
    step: s.step,
    type: s.type,
    capabilities: capabilitiesOf(s.type, { multiSelect: s.multiSelect }),
    elements: new Set([...s.elements].filter((e): e is ElementKindName => !!e)),
    wrongOptions: s.wrongOptions ?? 0,
    videoSound: !!s.videoSound,
  };
}

/** The first rule of a list the step breaks, or null. */
export function firstBroken(rules: readonly RuleName[], facts: StepFacts): Rule | null {
  for (const name of rules) {
    const r = RULES[name];
    if (!r.test(facts)) return r;
  }
  return null;
}
