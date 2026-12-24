import { type Capabilities, type FieldValues, fieldsOf, ownFieldsOf } from '@quiz-dock/contracts';
import type { FormValues } from '../routes/question-form-model';
import type { AnswerPayload, OptionPayload } from './editor';
import type { OptionValue } from './option-values';

/** What several interactions' forms are made of (SPECIFICATIONS-ANSWER-MODEL §8 septies). */

/** The own fields worth sending: those the type has and the author filled. */
export function fieldsToSend(
  values: FieldValues,
  caps: Capabilities,
  on: 'option' | 'question',
): FieldValues | undefined {
  const fields = fieldsOf(values, ownFieldsOf(caps, on));
  return Object.keys(fields).length > 0 ? fields : undefined;
}

/** Options written as texts; `ranked` sends their right order too. */
export function optionsToSend(
  v: FormValues,
  caps: Capabilities,
  struck: (o: OptionValue) => boolean,
  ranked = false,
): AnswerPayload {
  if (!caps.options) return {};
  return {
    options: v.options.map((o) => ({
      text: o.text || undefined,
      // A picture an answer already holds (an imported quiz) is kept, not lost on save.
      mediaId: o.mediaId ?? undefined,
      color: o.color as OptionPayload['color'],
      shape: o.shape as OptionPayload['shape'],
      isCorrect: o.isCorrect,
      correctOrderIndex: ranked ? o.correctOrderIndex : undefined,
      fields: fieldsToSend(o.fields, caps, 'option'),
      struck: struck(o) || undefined,
    })),
  };
}
