import type {
  LiveChoice,
  LiveInteraction,
  LiveValue,
  QuestionRevealPayload,
  QuestionStartPayload,
} from '@quiz-dock/contracts';

/**
 * What the live screens read of how a question is answered (SPECIFICATIONS-ANSWER-MODEL
 * §8 ter): its interaction, never its type.
 */

/** Several choices may be given: a tap ticks, a button sends. */
export const takesSeveral = (i: LiveInteraction): boolean => i.cardinality !== 'single';

/** Its answers are pictures alone: they are shown large, and the question has none of its own. */
export const answersArePictures = (i: LiveInteraction): boolean =>
  i.kind === 'choice' && i.choices.length > 0 && i.choices.every((c) => c.picture && !c.text);

/**
 * The right choices, to mark among the others. None for an order, whose choices are all
 * right and whose places are not, nor for an answer that is typed.
 */
export function rightChoices(i: LiveInteraction, correct: LiveValue[] | undefined): string[] {
  if (i.cardinality === 'ordered') return [];
  return i.choices.filter((c) => correct?.includes(c.id)).map((c) => c.id);
}

/** Each choice is counted at the reveal; an order's are all given, a typed answer has none. */
export const countsEachChoice = (i: LiveInteraction): boolean =>
  i.baseType === 'identifier' && i.cardinality !== 'ordered';

/**
 * How many people found the answer, of those who answered: where each value is counted (a
 * choice), once somebody answered. Null elsewhere: an order or a typed answer says only
 * the right one.
 */
export function foundBy(
  question: QuestionStartPayload,
  reveal: QuestionRevealPayload | null,
): { right: number; answered: number } | null {
  if (!question.interaction.graded || !reveal?.tally.counts || !reveal.tally.answered) return null;
  return { right: reveal.tally.right, answered: reveal.tally.answered };
}

/** What names a choice to whoever cannot see it: its text, else its picture's words, else its colour. */
export const choiceLabel = (c: Pick<LiveChoice, 'text' | 'color' | 'picture'>): string =>
  c.text || c.picture?.alt || c.color || '';
