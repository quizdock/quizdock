import {
  choiceId,
  choicesXml,
  correctKey,
  type ItemQuestion,
  itemXml,
  MATCH_CORRECT,
  ONE,
  optionsIn,
  promptIn,
  promptXml,
  RESPONSE,
  scoringByTemplate,
  setScore,
  variable,
} from '../../qti/item-xml';
import type { Preset } from '../interaction';

/** Ordering the options: the whole sequence, or (`partial`) one for each in its place. */
function orderItem(q: ItemQuestion): string {
  const placed = q.options.every((o) => o.correctOrderIndex !== null);
  const correct = placed
    ? [...q.options]
        .sort((a, b) => a.correctOrderIndex! - b.correctOrderIndex!)
        .map((o) => choiceId(o.id))
    : [];
  const inPlace = correct
    .map(
      (_, i) =>
        `<qti-response-condition><qti-response-if><qti-match><qti-index n="${i + 1}">${variable}</qti-index><qti-index n="${i + 1}">${correctKey}</qti-index></qti-match>${setScore(`<qti-sum><qti-variable identifier="SCORE"/>${ONE}</qti-sum>`)}</qti-response-if></qti-response-condition>`,
    )
    .join('');
  return itemXml(q, {
    cardinality: 'ordered',
    baseType: 'identifier',
    correct,
    body: `<qti-order-interaction response-identifier="${RESPONSE}">${promptXml(q)}${choicesXml(q)}</qti-order-interaction>`,
    processing: q.scoring === 'partial' ? { rules: inPlace } : { template: MATCH_CORRECT },
  });
}

export const orderPreset: Preset = {
  write: orderItem,
  read: ({ body, processing, correct }) => ({
    prompt: promptIn(body, 'qti-prompt'),
    scoring: scoringByTemplate(processing),
    options: optionsIn(body, (id) => ({
      isCorrect: false,
      correctOrderIndex: correct.includes(id) ? correct.indexOf(id) : null,
    })),
  }),
};
