import type { Scoring } from '../question-content';
import { Registry, type Described } from './registry';

/**
 * Step types (SPECIFICATIONS-STEP-MODEL §3): what a question or a slide is, said once.
 * A type declares an answer mode and a configuration; its capabilities follow from them,
 * and the element kinds and the rules read the capabilities, never the type's name.
 */

/** How players answer: by choosing options, by ordering them, by typing a value. Open to more. */
export type AnswerMode = 'pick' | 'order' | 'input' | (string & {});
/** The value typed in an `input` mode. Open to more. */
export type InputType = 'text' | 'number' | (string & {});

export interface StepTypeDescriptor extends Described {
  /** A slide shows; a question takes answers. */
  step: 'question' | 'slide';
  /** Null for a step without answers (a slide). */
  answerMode: AnswerMode | null;
  inputType?: InputType;
  /** It has a right answer: every mode but a poll's. */
  graded: boolean;
  /** Its options: words or media, a fixed count, and whether several may be right. */
  options?: {
    media: boolean;
    /** Always the same count (a true or false: two). */
    fixed?: number;
    /** Several right options: never, always, or as the author sets it (`multiSelect`). */
    severalRight: 'never' | 'always' | 'configurable';
  };
  /** Scorings besides `standard`, each with the capability it needs if any. */
  scorings: readonly { scoring: Scoring; needs?: 'severalRight' }[];
  /** Where a new step of the type starts. */
  defaults: { timeLimitS: number; icon: string };
}

/** What a step of a type offers, its configuration read (`multiSelect`). */
export interface Capabilities {
  answerMode: AnswerMode | null;
  inputType: InputType | null;
  graded: boolean;
  /** It is answered through a list of options (`pick` or `order`). */
  options: boolean;
  severalRight: boolean;
  mediaOptions: boolean;
  /** At most this many options; null when the author sets the count. */
  fixedOptions: number | null;
}

export const stepTypes = new Registry<StepTypeDescriptor>('step type');

const builtIn = (d: Omit<StepTypeDescriptor, 'id'>) =>
  stepTypes.register({ ...d, id: `quizdock.${d.name}` });

builtIn({
  name: 'single_choice',
  step: 'question',
  answerMode: 'pick',
  graded: true,
  options: { media: false, severalRight: 'never' },
  scorings: [],
  defaults: { timeLimitS: 20, icon: 'circle-dot' },
});
builtIn({
  name: 'multiple_choice',
  step: 'question',
  answerMode: 'pick',
  graded: true,
  options: { media: false, severalRight: 'always' },
  scorings: [{ scoring: 'partial', needs: 'severalRight' }],
  defaults: { timeLimitS: 20, icon: 'square-check' },
});
builtIn({
  name: 'true_false',
  step: 'question',
  answerMode: 'pick',
  graded: true,
  options: { media: false, fixed: 2, severalRight: 'never' },
  scorings: [],
  defaults: { timeLimitS: 10, icon: 'check-check' },
});
builtIn({
  name: 'text_input',
  step: 'question',
  answerMode: 'input',
  inputType: 'text',
  graded: true,
  scorings: [{ scoring: 'lenient' }],
  defaults: { timeLimitS: 30, icon: 'text-cursor-input' },
});
builtIn({
  name: 'numeric',
  step: 'question',
  answerMode: 'input',
  inputType: 'number',
  graded: true,
  scorings: [{ scoring: 'closest' }],
  defaults: { timeLimitS: 20, icon: 'hash' },
});
builtIn({
  name: 'ordering',
  step: 'question',
  answerMode: 'order',
  graded: true,
  options: { media: false, severalRight: 'never' },
  scorings: [{ scoring: 'partial' }],
  defaults: { timeLimitS: 20, icon: 'arrow-down-wide-narrow' },
});
builtIn({
  name: 'poll',
  step: 'question',
  answerMode: 'pick',
  graded: false,
  options: { media: false, severalRight: 'never' },
  scorings: [],
  defaults: { timeLimitS: 20, icon: 'bar-chart-3' },
});
builtIn({
  name: 'image_choice',
  step: 'question',
  answerMode: 'pick',
  graded: true,
  options: { media: true, severalRight: 'configurable' },
  scorings: [{ scoring: 'partial', needs: 'severalRight' }],
  defaults: { timeLimitS: 20, icon: 'layout-grid' },
});
builtIn({
  name: 'slide',
  step: 'slide',
  answerMode: null,
  graded: false,
  scorings: [],
  defaults: { timeLimitS: 0, icon: 'presentation' },
});

/** What a type offers, its configuration read; an unknown type offers nothing. */
export function capabilitiesOf(type: string, config: { multiSelect?: boolean } = {}): Capabilities {
  const d = stepTypes.get(type);
  const several = d?.options?.severalRight;
  return {
    answerMode: d?.answerMode ?? null,
    inputType: d?.inputType ?? null,
    graded: d?.graded ?? false,
    options: !!d?.options,
    severalRight: several === 'always' || (several === 'configurable' && !!config.multiSelect),
    mediaOptions: !!d?.options?.media,
    fixedOptions: d?.options?.fixed ?? null,
  };
}

/** The scorings a step offers besides `standard`, its configuration read. */
export function scoringsOf(type: string, config: { multiSelect?: boolean } = {}): Scoring[] {
  const caps = capabilitiesOf(type, config);
  return (stepTypes.get(type)?.scorings ?? [])
    .filter((s) => !s.needs || caps[s.needs])
    .map((s) => s.scoring);
}
