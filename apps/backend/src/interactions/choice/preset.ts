import type { Capabilities } from '@quiz-dock/contracts';
import {
  choiceId,
  choicesXml,
  type ItemQuestion,
  itemXml,
  MAP_RESPONSE,
  MATCH_CORRECT,
  optionsIn,
  type Parts,
  promptIn,
  promptXml,
  RESPONSE,
  scoringByTemplate,
} from '../../qti/item-xml';
import type { Preset } from '../interaction';

/** Choosing options: one (`match_correct`), or several, all or nothing or each one counted. */
function choiceItem(q: ItemQuestion, caps: Capabilities): string {
  const several = caps.severalRight;
  const parts: Parts = {
    cardinality: several ? 'multiple' : 'single',
    baseType: 'identifier',
    correct: [],
    body: `<qti-choice-interaction response-identifier="${RESPONSE}" max-choices="${several ? 0 : 1}">${promptXml(q)}${choicesXml(q)}</qti-choice-interaction>`,
  };
  // A poll has no key: its answers are counted, never graded.
  if (!caps.graded) return itemXml(q, parts);
  // `partial`: each right tick earns one, each wrong tick takes one back, never below 0.
  const partial = q.scoring === 'partial';
  return itemXml(q, {
    ...parts,
    correct: q.options.filter((o) => o.isCorrect).map((o) => choiceId(o.id)),
    ...(partial ? { mapping: q.options.map((o) => [choiceId(o.id), o.isCorrect ? 1 : -1]) } : {}),
    processing: { template: partial ? MAP_RESPONSE : MATCH_CORRECT },
  });
}

export const choicePreset: Preset = {
  write: choiceItem,
  read: ({ body, processing, correct }) => ({
    prompt: promptIn(body, 'qti-prompt'),
    scoring: scoringByTemplate(processing),
    options: optionsIn(body, (id) => ({
      isCorrect: correct.includes(id),
      correctOrderIndex: null,
    })),
  }),
};
