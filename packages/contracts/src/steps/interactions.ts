import type { QuestionCompletenessInput, QuestionIssue } from '../question-content';
import { type OwnField, textField } from './fields';
import { Registry, type Described } from './registry';
import type { Capabilities } from './step-types';

/**
 * The interactions a question is answered by (SPECIFICATIONS-ANSWER-MODEL §8 quater), by
 * their QTI names: which fields of a question's content each gives a meaning to, those it
 * alone has, and what it still needs to be played. Said here once: the schema, the completeness rules, the
 * server and the editor ask this, none tests an interaction's name.
 */

/** An interaction's QTI name. Open to more. */
export type InteractionKind = 'choice' | 'order' | 'textEntry' | 'match' | (string & {});
/** What a response is made of: a choice's name, a text, a number, two choices paired. Open to more. */
export type BaseType = 'identifier' | 'string' | 'float' | 'directedPair' | (string & {});

/** The parts of a question's content that say its answers, for any interaction to use. */
export type AnswerField =
  /** The options themselves. */
  | 'options'
  /** Which options are right. */
  | 'isCorrect'
  /** Each option's place in the right order. */
  | 'correctOrderIndex'
  /** The texts accepted. */
  | 'acceptedAnswers'
  /** The number expected and its tolerance. */
  | 'numeric';

/** What the checks of the structure read of an option. */
interface OptionInput {
  isCorrect?: boolean;
  correctOrderIndex?: number;
}

export interface InteractionDescriptor extends Described {
  /** The fields it reads; the others are refused, and never stored. */
  fields: (type: Pick<Capabilities, 'baseType' | 'graded'>) => readonly AnswerField[];
  /** The fields it alone has: carried in `fields`, on the options or on the question. */
  own?: readonly OwnField[];
  /** What is wrong in its fields, even in a draft. */
  refused?: (q: { options: readonly OptionInput[] }, caps: Capabilities) => QuestionIssue[];
  /** What it still needs to be played. */
  missing?: (q: QuestionCompletenessInput, caps: Capabilities) => QuestionIssue[];
}

export const interactions = new Registry<InteractionDescriptor>('interaction');

const builtIn = (d: Omit<InteractionDescriptor, 'id'>) =>
  interactions.register({ ...d, id: `quizdock.${d.name}` });

builtIn({
  name: 'choice',
  fields: ({ graded }) => (graded ? ['options', 'isCorrect'] : ['options']),
  // Its right answers: one, or some when several may be right.
  missing: (q, caps) => {
    if (!caps.graded) return [];
    const right = (q.options ?? []).filter((o) => o.isCorrect).length;
    if (caps.severalRight) {
      return right < 1 ? [{ code: 'question.options.some_correct', path: ['options'] }] : [];
    }
    return right !== 1 ? [{ code: 'question.options.one_correct', path: ['options'] }] : [];
  },
});

builtIn({
  name: 'order',
  fields: () => ['options', 'correctOrderIndex'],
  // Positions are chosen by swapping them: always a permutation of 0..n-1.
  refused: ({ options }) => {
    const places = options.map((o) => o.correctOrderIndex).sort((a, b) => (a ?? -1) - (b ?? -1));
    return places.every((place, i) => place === i)
      ? []
      : [{ code: 'question.ordering.positions', path: ['options'] }];
  },
});

/** The options whose text on one side is another's too: nothing tells them apart. */
const repeated = (texts: readonly string[]) =>
  texts.flatMap((text, i) => (text && texts.indexOf(text) !== i ? [i] : []));

builtIn({
  name: 'match',
  fields: () => ['options'],
  // The option's text on one side, the one it goes with on the other.
  own: [{ name: 'match', on: 'option', kind: 'text' }],
  // Both sides of every pair, each side telling its pairs apart: two the same, and a right
  // answer would be marked wrong.
  missing: ({ options = [] }) =>
    [
      { side: ['text'], texts: options.map((o) => o.text?.trim() ?? '') },
      { side: ['fields', 'match'], texts: options.map((o) => textField(o.fields, 'match').trim()) },
    ].flatMap(({ side, texts }) => {
      const issue = (code: string) => (i: number) => ({ code, path: ['options', i, ...side] });
      return [
        ...texts.flatMap((text, i) => (text ? [] : [i])).map(issue('question.match.required')),
        ...repeated(texts).map(issue('question.match.repeated')),
      ];
    }),
});

/** A typed answer, by what is typed. */
const TYPED: Record<string, Pick<InteractionDescriptor, 'missing'> & { field: AnswerField }> = {
  string: {
    field: 'acceptedAnswers',
    missing: (q) =>
      (q.acceptedAnswers ?? []).some((a) => a.text.trim())
        ? []
        : [{ code: 'question.accepted_answers.required', path: ['acceptedAnswers'] }],
  },
  float: {
    field: 'numeric',
    missing: (q) => [
      ...(q.numericValue == null
        ? [{ code: 'question.numeric.value_required', path: ['numericValue'] }]
        : []),
      ...(q.numericTolerance == null
        ? [{ code: 'question.numeric.tolerance_required', path: ['numericTolerance'] }]
        : []),
    ],
  },
};

builtIn({
  name: 'textEntry',
  fields: ({ baseType }) => {
    const typed = TYPED[baseType ?? ''];
    return typed ? [typed.field] : [];
  },
  missing: (q, caps) => TYPED[caps.baseType ?? '']?.missing?.(q, caps) ?? [],
});
