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
