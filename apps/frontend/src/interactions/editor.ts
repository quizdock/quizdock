import {
  type Capabilities,
  capabilitiesOf,
  type FieldValues,
  type OPTION_COLORS,
  type OPTION_SHAPES,
  type QuestionMedia,
} from '@quiz-dock/contracts';
import type { useSensors } from '@dnd-kit/core';
import type { ComponentType } from 'react';
import type { FieldIssue } from '@/lib/question-issues';
import type { FormValues, QType, QuestionFormApi } from '../routes/question-form-model';
import { choice } from './choice/editor';
import { match } from './match/editor';
import type { OptionValue } from './option-values';
import { order } from './order/editor';
import { textEntry } from './text-entry/editor';

/**
 * An interaction in the question's form (SPECIFICATIONS-ANSWER-MODEL §8 septies): its answers'
 * fields, what is sent of them, what a new question starts with. Each has its folder here; the
 * form asks this, and knows no interaction's name. How a question reads once written is its
 * screens' (`screens.tsx`), which the phone loads: it never loads this.
 */

/** An option as the form sends it. */
export interface OptionPayload {
  text?: string;
  mediaId?: string;
  alt?: string;
  color: (typeof OPTION_COLORS)[number];
  shape: (typeof OPTION_SHAPES)[number];
  isCorrect: boolean;
  correctOrderIndex?: number;
  /** What its interaction alone has of an option. */
  fields?: FieldValues;
  struck?: true;
}

/** What an interaction sends of its answers, over the question's own fields. */
export interface AnswerPayload {
  options?: OptionPayload[];
  /** Whether several options may be right, where the author sets it. */
  multiSelect?: boolean;
  /** The question's media, when its answers take the place of its visual. */
  media?: QuestionMedia;
  acceptedAnswers?: { text: string }[];
  numericValue?: number;
  numericTolerance?: number;
}

export interface AnswerFieldsProps {
  form: QuestionFormApi;
  type: QType;
  caps: Capabilities;
  options: OptionValue[];
  /** Writes the options: their colour, shape and rank follow their place. */
  setOptions: (next: OptionValue[]) => void;
  /** Says an option right or not, by the type's rules. */
  setCorrect: (index: number, checked: boolean) => void;
  /** An answer to remove: the form asks first. */
  onRemoveAsked: (index: number) => void;
  sensors: ReturnType<typeof useSensors>;
  /** What the form has to say of its fields. */
  issues: FieldIssue[];
  /** The form was checked: what is missing shows. */
  checked: boolean;
}

/** An option of a list its type writes: the key of its words, in the quiz's language, and whether it is ticked. */
export interface FixedOption {
  label: string;
  correct?: boolean;
}

export interface InteractionEditor {
  /** What the form sends of its answers; `struck` says the options the 50:50 strikes. */
  payload: (
    v: FormValues,
    caps: Capabilities,
    struck: (o: OptionValue) => boolean,
  ) => AnswerPayload;
  /** Its answers' fields in the question's form. */
  Fields: ComponentType<AnswerFieldsProps>;
  /** What a question changed to it starts with, when it must not start empty. */
  starts?: (form: QuestionFormApi, caps: Capabilities) => void;
  /** The options of its types that write their own list. */
  fixedOptions?: Record<string, readonly FixedOption[]>;
}

const registered = new Map<string, InteractionEditor>();

/** Adds an interaction to the question's form; one already taken is refused. */
export function registerInteractionEditor(name: string, editor: InteractionEditor): void {
  if (registered.has(name)) throw new Error(`interaction: "${name}" is already registered`);
  registered.set(name, editor);
}

Object.entries({ choice, order, match, textEntry }).forEach(([name, editor]) =>
  registerInteractionEditor(name, editor),
);

/** An interaction the form was not told of: nothing to fill, nothing sent. */
const UNKNOWN: InteractionEditor = { payload: () => ({}), Fields: () => null };

/** An interaction's part of the question's form, by its name. */
export function interactionEditor(name: string | null): InteractionEditor {
  return (name && registered.get(name)) || UNKNOWN;
}

/** The options a type's fixed list starts with; null when the author writes the list. */
export function fixedOptionsOf(type: string): readonly FixedOption[] | null {
  return interactionEditor(capabilitiesOf(type).interaction).fixedOptions?.[type] ?? null;
}
