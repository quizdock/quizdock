import type {
  LiveChoice,
  LiveInteraction,
  LiveValue,
  QuestionRevealPayload,
} from '@quiz-dock/contracts';
import { capsOf } from '@/steps/step-caps';

/** A choice as a test writes it: what it leaves out is not there. */
type Choice = Pick<LiveChoice, 'id'> & Partial<Record<keyof LiveChoice, unknown>>;

/** How a question of one of QuizDock's types is answered, as the server reads it from its item. */
export function interactionOf(
  type: string,
  choices: readonly Choice[] = [],
  several = false,
): LiveInteraction {
  const caps = capsOf({ type, multiSelect: several });
  const kinds: Record<string, string> = { pick: 'choice', order: 'order', input: 'textEntry' };
  const baseTypes: Record<string, string> = { number: 'float', text: 'string' };
  const kind = kinds[caps.answerMode ?? ''] ?? type;
  const order = kind === 'order';
  return {
    kind,
    responseId: 'RESPONSE',
    cardinality: order ? 'ordered' : caps.severalRight ? 'multiple' : 'single',
    baseType: baseTypes[caps.inputType ?? ''] ?? 'identifier',
    maxChoices: order ? choices.length : caps.severalRight ? 0 : 1,
    choices: choices.map((c) => ({ text: '', ...c }) as LiveChoice),
    graded: caps.graded,
  };
}

/** A reveal; by default each person gave one value, and those who gave a right one found it. */
export function revealed(
  correct: LiveValue[],
  counts?: Record<string, number>,
  over: Partial<QuestionRevealPayload> = {},
): QuestionRevealPayload {
  const given = Object.entries(counts ?? {});
  const sum = (rows: [string, number][]) => rows.reduce((n, [, count]) => n + count, 0);
  return {
    correct,
    tally: {
      answered: sum(given),
      right: sum(given.filter(([value]) => correct.includes(value))),
      ...(counts ? { counts } : {}),
    },
    ...over,
  };
}
