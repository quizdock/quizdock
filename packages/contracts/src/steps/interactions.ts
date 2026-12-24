import type { QuestionCompletenessInput, QuestionIssue } from '../question-content';
import type { OwnField } from './fields';
import { Registry, type Described } from './registry';
import type { Capabilities } from './step-types';

/**
 * The interactions a question is answered by (SPECIFICATIONS-ANSWER-MODEL §8 quater), by
 * their QTI names: which fields of a question's content each gives a meaning to, those it
 * alone has, and what it still needs to be played. Said here once: the schema, the completeness rules, the
 * server and the editor ask this, none tests an interaction's name. QuizDock's own are in
 * `../interactions/`, a file each.
 */

/** An interaction's QTI name. Open to more. */
export type InteractionKind = string;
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
