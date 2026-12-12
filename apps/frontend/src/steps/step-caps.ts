import { capabilitiesOf, type Capabilities, stepTypes } from '@quiz-dock/contracts';

/**
 * What a step offers (SPECIFICATIONS-STEP-MODEL §3), read from its type and its
 * configuration. The screens and the editor ask this, never the type's name: a type
 * to come works wherever its capabilities do.
 */
export function capsOf(step: { type: string; multiSelect?: boolean | null }): Capabilities {
  return capabilitiesOf(step.type, { multiSelect: !!step.multiSelect });
}

/** Whether the author sets if several options may be right (`multiSelect`). */
export function severalRightIsSet(type: string): boolean {
  return stepTypes.get(type)?.options?.severalRight === 'configurable';
}

/**
 * The options a type's fixed list starts with, as the editor writes them: the key of
 * each one's words, in the quiz's language, and the one ticked. Null when the author
 * writes the list.
 */
const FIXED_OPTIONS: Record<string, readonly { label: string; correct?: boolean }[]> = {
  // "True" ticked: the most common answer is one click away.
  true_false: [
    { label: 'questionForm.trueOption', correct: true },
    { label: 'questionForm.falseOption' },
  ],
};
export function fixedOptionsOf(
  type: string,
): readonly { label: string; correct?: boolean }[] | null {
  return capabilitiesOf(type).fixedOptions === null ? null : (FIXED_OPTIONS[type] ?? null);
}
