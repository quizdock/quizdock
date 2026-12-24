import { normalizeAnswer } from '@quiz-dock/contracts';
import {
  all,
  cleanText,
  correctKey,
  escapeText,
  first,
  type ItemParts,
  type ItemQuestion,
  itemXml,
  ONE,
  promptIn,
  RESPONSE,
  setScore,
  variable,
} from '../../qti/item-xml';
import { QUIZDOCK_OPERATORS } from '../../qti/quizdock-operators';
import type { Preset } from '../interaction';

/** A typed value under its question: its base type is the response declaration's. */
const typed = (q: ItemQuestion) =>
  `<p>${escapeText(q.prompt)}</p><p><qti-text-entry-interaction response-identifier="${RESPONSE}"/></p>`;

const operator = (name: string, operands: string) =>
  `<qti-custom-operator class="${name}">${operands}</qti-custom-operator>`;

/**
 * A text among the accepted ones, as QuizDock compares texts (`quizdock.normalize`, on
 * both sides: the item keeps the author's spelling); `lenient` takes one within a typo or
 * two (`quizdock.nearMember`).
 */
function textItem(q: ItemQuestion): string {
  const answer = operator(QUIZDOCK_OPERATORS.normalize, variable);
  const accepted = operator(
    QUIZDOCK_OPERATORS.normalize,
    `<qti-multiple>${q.acceptedAnswers
      .map((t) => `<qti-base-value base-type="string">${escapeText(t)}</qti-base-value>`)
      .join('')}</qti-multiple>`,
  );
  const near =
    q.scoring === 'lenient'
      ? `<qti-response-else-if>${operator(QUIZDOCK_OPERATORS.nearMember, answer + accepted)}${setScore(ONE)}</qti-response-else-if>`
      : '';
  // One that normalises to nothing (a lone accent) accepts nothing: never the key.
  const first = q.acceptedAnswers.find((t) => normalizeAnswer(cleanText(t)) !== '');
  return itemXml(q, {
    cardinality: 'single',
    baseType: 'string',
    correct: first === undefined ? [] : [first],
    body: typed(q),
    processing: {
      rules: `<qti-response-condition><qti-response-if><qti-member>${answer}${accepted}</qti-member>${setScore(ONE)}</qti-response-if>${near}</qti-response-condition>`,
    },
  });
}

/** A number within the tolerance of the target (`closest` ranks the room at the reveal, apart). */
function numberItem(q: ItemQuestion): string {
  const tolerance = q.numericTolerance;
  // Not set yet, in a draft: said as such, which QTI holds for incomplete, as it is.
  const mode =
    tolerance === null
      ? 'tolerance-mode="absolute"'
      : tolerance === 0
        ? 'tolerance-mode="exact"'
        : `tolerance-mode="absolute" tolerance="${tolerance}"`;
  return itemXml(q, {
    cardinality: 'single',
    baseType: 'float',
    correct: q.numericValue === null ? [] : [String(q.numericValue)],
    body: typed(q),
    processing: {
      rules: `<qti-response-condition><qti-response-if><qti-equal ${mode}>${variable}${correctKey}</qti-equal>${setScore(ONE)}</qti-response-if></qti-response-condition>`,
    },
  });
}

function numberIn({ body, processing, correct }: ItemParts): Partial<ItemQuestion> {
  const equal = first(processing, 'qti-equal')?.attributes;
  return {
    prompt: promptIn(body, 'p'),
    numericValue: correct.length > 0 ? Number(correct[0]) : null,
    numericTolerance:
      equal?.['tolerance-mode'] === 'exact'
        ? 0
        : equal?.tolerance === undefined
          ? null
          : Number(equal.tolerance),
  };
}

const textIn = ({ body, processing }: ItemParts): Partial<ItemQuestion> => ({
  prompt: promptIn(body, 'p'),
  scoring: first(processing, 'qti-response-else-if') ? 'lenient' : 'standard',
  // The first list of texts: `lenient` says the same one again.
  acceptedAnswers: all(first(processing, 'qti-multiple'), 'qti-base-value').map((v) => v.text),
});

export const textEntryPreset: Preset = {
  write: (q, caps) => (caps.baseType === 'float' ? numberItem(q) : textItem(q)),
  read: (parts, caps) => (caps.baseType === 'float' ? numberIn(parts) : textIn(parts)),
};
