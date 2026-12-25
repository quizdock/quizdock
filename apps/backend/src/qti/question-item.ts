import {
  type FieldValues,
  type QtiResponseValue,
  capabilitiesOf,
  fieldsOf,
  ownFieldsOf,
} from '@quiz-dock/contracts';
import type { AnswerValue, SnapshotQuestion } from '../game/game.types';
import type { QuestionView } from '../steps/step-rows';
import { choiceId, cleanText, type ItemQuestion } from './item-xml';
import { itemScoring, settlePreset, writePreset } from './preset-item';

/**
 * Today's questions as their preset's items (SPECIFICATIONS-ANSWER-MODEL §5): from a
 * game's frozen question, which the engine grades with, or from a question's rows.
 */

/**
 * A game's question as an item the engine takes, when its snapshot holds none; null for a
 * step that takes no answer. A question from before a rule it breaks still plays: one
 * right option where only one may be, no tolerance for none.
 */
export function questionItem(q: SnapshotQuestion): string | null {
  const caps = capabilitiesOf(q.type, { multiSelect: q.multiSelect });
  const theRight = caps.severalRight ? undefined : q.options.find((o) => o.isCorrect);
  return writePreset({
    id: q.id,
    type: q.type,
    prompt: q.prompt,
    scoring: itemScoring(q.type, !!q.multiSelect, q.scoring),
    multiSelect: !!q.multiSelect,
    numericValue: q.numericValue,
    numericTolerance: caps.fields.has('numeric') ? (q.numericTolerance ?? 0) : null,
    // Its interaction's own fields are its item's alone: without one, they are empty.
    fields: {},
    options: q.options.map((o) => ({
      id: o.id,
      text: o.text ?? '',
      picture: o.media ? { src: o.media.url, alt: o.media.alt ?? '' } : null,
      isCorrect: caps.severalRight ? o.isCorrect : o === theRight,
      correctOrderIndex: o.correctOrderIndex,
      fields: {},
    })),
    acceptedAnswers: q.acceptedAnswersNormalized,
  });
}

/** A picture in a stored item: its asset, never its URL, which the instance may change. */
const MEDIA = 'media/';
export const itemMediaSrc = (mediaId: string) => `${MEDIA}${mediaId}`;
export const itemMediaId = (src: string): string | null =>
  src.startsWith(MEDIA) ? src.slice(MEDIA.length) : null;

/** What a question's rows say that its item says too. */
export type ItemRows = Pick<QuestionView, 'id' | 'type' | 'prompt' | 'scoring' | 'multiSelect'> & {
  numericValue: { toString(): string } | null;
  numericTolerance: { toString(): string } | null;
  options: Pick<
    QuestionView['options'][number],
    'id' | 'text' | 'mediaId' | 'alt' | 'isCorrect' | 'correctOrderIndex' | 'fields' | 'place'
  >[];
  acceptedAnswers: { text: string }[];
  fields?: FieldValues;
};

/**
 * A question's rows as its item holds them: what the type gives a meaning to, and
 * nothing else (an ordering's `isCorrect` says nothing).
 */
export function itemQuestionOf(q: ItemRows): ItemQuestion {
  const caps = capabilitiesOf(q.type, { multiSelect: q.multiSelect });
  const decimal = (v: { toString(): string } | null) =>
    v === null || !caps.fields.has('numeric') ? null : Number(v.toString());
  return {
    id: q.id,
    type: q.type,
    prompt: cleanText(q.prompt),
    scoring: itemScoring(q.type, q.multiSelect, q.scoring),
    multiSelect: q.multiSelect,
    numericValue: decimal(q.numericValue),
    numericTolerance: decimal(q.numericTolerance),
    options: caps.options
      ? q.options.map((o) => ({
          id: o.id,
          text: cleanText(o.text ?? ''),
          picture:
            o.mediaId || o.alt
              ? { src: o.mediaId ? itemMediaSrc(o.mediaId) : '', alt: cleanText(o.alt ?? '') }
              : null,
          isCorrect: caps.fields.has('isCorrect') && o.isCorrect,
          correctOrderIndex: caps.fields.has('correctOrderIndex') ? o.correctOrderIndex : null,
          // No column holds them: read from the item, and empty without one.
          fields: fieldsOf(o.fields, ownFieldsOf(caps, 'option'), cleanText),
          ...(o.place === undefined ? {} : { place: o.place }),
        }))
      : [],
    acceptedAnswers: caps.fields.has('acceptedAnswers')
      ? q.acceptedAnswers.map((a) => cleanText(a.text))
      : [],
    fields: fieldsOf(q.fields, ownFieldsOf(caps, 'question'), cleanText),
  };
}

/** A question's item as it is stored, written from its rows; null for a step without answers. */
export const storedItem = (q: ItemRows): string | null => writePreset(itemQuestionOf(q));

/** The same from what an author just wrote, with what its interaction settles by itself. */
export const writtenItem = (q: ItemRows): string | null =>
  writePreset(settlePreset(itemQuestionOf(q)));

/** A participant's answer as the item's response: options by their QTI identifiers. */
export function responseOf(q: SnapshotQuestion, answer: AnswerValue): QtiResponseValue {
  const options = new Set(q.options.map((o) => o.id));
  const named = (v: string) => (options.has(v) ? choiceId(v) : v);
  if (Array.isArray(answer)) return answer.map(named);
  return typeof answer === 'string' ? named(answer) : answer;
}
