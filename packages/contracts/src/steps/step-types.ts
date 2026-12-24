import type { Scoring } from '../question-content';
import type { OwnField } from './fields';
import {
  type AnswerField,
  type BaseType,
  type InteractionKind,
  interactions,
} from './interactions';
import { Registry, type Described } from './registry';

/**
 * Step types (SPECIFICATIONS-STEP-MODEL §3): what a question or a slide is, said once.
 * A type declares its interaction and a configuration; its capabilities follow from them,
 * and the element kinds and the rules read the capabilities, never the type's name.
 */

export interface StepTypeDescriptor extends Described {
  /** A slide shows; a question takes answers. */
  step: 'question' | 'slide';
  /** The QTI interaction it is answered by; null for a step without answers (a slide). */
  interaction: InteractionKind | null;
  /** What its response is made of: `identifier` when not said. */
  baseType?: BaseType;
  /** It has a right answer: every question but a poll. */
  graded: boolean;
  /** Its options: words or media, a fixed count, and whether several may be right. */
  options?: {
    media: boolean;
    /** Always the same count (a true or false: two). */
    fixed?: number;
    /** At most this many, where a screen holds fewer than usual. */
    max?: number;
    /** Several right options: never, always, or as the author sets it (`multiSelect`). */
    severalRight: 'never' | 'always' | 'configurable';
  };
  /** Scorings besides `standard`, each with the capability it needs if any. */
  scorings: readonly { scoring: Scoring; needs?: 'severalRight' }[];
  /** Where a new step of the type starts: `standard` when its scoring is not said. */
  defaults: { timeLimitS: number; icon: string; scoring?: Scoring };
}

/** What a step of a type offers, its configuration read (`multiSelect`). */
export interface Capabilities {
  interaction: InteractionKind | null;
  /** Null for a step without answers. */
  baseType: BaseType | null;
  graded: boolean;
  /** The fields of its content that say its answers; the others mean nothing for it. */
  fields: ReadonlySet<AnswerField>;
  /** The fields its interaction alone has, carried in `fields`. */
  own: readonly OwnField[];
  /** It is answered through a list of options. */
  options: boolean;
  severalRight: boolean;
  mediaOptions: boolean;
  /** At most this many options; null when the author sets the count. */
  fixedOptions: number | null;
  /** At most this many options of its own; null for the usual limit. */
  maxOptions: number | null;
}

export const stepTypes = new Registry<StepTypeDescriptor>('step type');

const builtIn = (d: Omit<StepTypeDescriptor, 'id'>) =>
  stepTypes.register({ ...d, id: `quizdock.${d.name}` });

builtIn({
  name: 'single_choice',
  step: 'question',
  interaction: 'choice',
  graded: true,
  options: { media: false, severalRight: 'never' },
  scorings: [],
  defaults: { timeLimitS: 20, icon: 'circle-dot' },
});
builtIn({
  name: 'multiple_choice',
  step: 'question',
  interaction: 'choice',
  graded: true,
  options: { media: false, severalRight: 'always' },
  scorings: [{ scoring: 'partial', needs: 'severalRight' }],
  defaults: { timeLimitS: 20, icon: 'square-check' },
});
builtIn({
  name: 'true_false',
  step: 'question',
  interaction: 'choice',
  graded: true,
  options: { media: false, fixed: 2, severalRight: 'never' },
  scorings: [],
  defaults: { timeLimitS: 10, icon: 'check-check' },
});
builtIn({
  name: 'text_input',
  step: 'question',
  interaction: 'textEntry',
  baseType: 'string',
  graded: true,
  scorings: [{ scoring: 'lenient' }],
  defaults: { timeLimitS: 30, icon: 'text-cursor-input' },
});
builtIn({
  name: 'numeric',
  step: 'question',
  interaction: 'textEntry',
  baseType: 'float',
  graded: true,
  scorings: [{ scoring: 'closest' }],
  defaults: { timeLimitS: 20, icon: 'hash' },
});
builtIn({
  name: 'ordering',
  step: 'question',
  interaction: 'order',
  graded: true,
  options: { media: false, severalRight: 'never' },
  scorings: [{ scoring: 'partial' }],
  defaults: { timeLimitS: 20, icon: 'arrow-down-wide-narrow' },
});
builtIn({
  name: 'matching',
  step: 'question',
  interaction: 'match',
  baseType: 'directedPair',
  graded: true,
  // One option per pair. Six pairs are what two columns hold on a phone.
  options: { media: false, max: 6, severalRight: 'never' },
  scorings: [{ scoring: 'partial' }],
  // A wrong pair always brings a second one: all or nothing would be harsh.
  defaults: { timeLimitS: 45, icon: 'link', scoring: 'partial' },
});
builtIn({
  name: 'poll',
  step: 'question',
  interaction: 'choice',
  graded: false,
  options: { media: false, severalRight: 'never' },
  scorings: [],
  defaults: { timeLimitS: 20, icon: 'bar-chart-3' },
});
builtIn({
  name: 'image_choice',
  step: 'question',
  interaction: 'choice',
  graded: true,
  options: { media: true, severalRight: 'configurable' },
  scorings: [{ scoring: 'partial', needs: 'severalRight' }],
  defaults: { timeLimitS: 20, icon: 'layout-grid' },
});
builtIn({
  name: 'slide',
  step: 'slide',
  interaction: null,
  graded: false,
  scorings: [],
  defaults: { timeLimitS: 0, icon: 'presentation' },
});

/** What a type offers, its configuration read; an unknown type offers nothing. */
export function capabilitiesOf(type: string, config: { multiSelect?: boolean } = {}): Capabilities {
  const d = stepTypes.get(type);
  const several = d?.options?.severalRight;
  const interaction = d?.interaction ?? null;
  const baseType = interaction === null ? null : (d?.baseType ?? 'identifier');
  const graded = d?.graded ?? false;
  const described = interactions.get(interaction ?? '');
  return {
    interaction,
    baseType,
    graded,
    fields: new Set(described?.fields({ baseType, graded })),
    own: described?.own ?? [],
    options: !!d?.options,
    severalRight: several === 'always' || (several === 'configurable' && !!config.multiSelect),
    mediaOptions: !!d?.options?.media,
    fixedOptions: d?.options?.fixed ?? null,
    maxOptions: d?.options?.max ?? null,
  };
}

/** The own fields of a type's options, or of its question. */
export const ownFieldsOf = (caps: Capabilities, on: OwnField['on']): readonly OwnField[] =>
  caps.own.filter((field) => field.on === on);

/** The scorings a step offers besides `standard`, its configuration read. */
export function scoringsOf(type: string, config: { multiSelect?: boolean } = {}): Scoring[] {
  const caps = capabilitiesOf(type, config);
  return (stepTypes.get(type)?.scorings ?? [])
    .filter((s) => !s.needs || caps[s.needs])
    .map((s) => s.scoring);
}
