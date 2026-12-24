import { Logger } from '@nestjs/common';
import { type Prisma } from '@prisma/client';
import { normalizeAnswer } from '@quiz-dock/contracts';
import type { ItemQuestion } from '../qti/item-xml';
import { readPreset } from '../qti/preset-item';
import { itemQuestionOf, storedItem } from '../qti/question-item';
import { isQuestionStep, questionOf, type StepRow } from './step-rows';

/**
 * A stored question read from its QTI item (SPECIFICATIONS-ANSWER-MODEL §8 bis, step 2c):
 * its words, its choices and its key are the item's; what the item does not say (colours,
 * pictures, what a 50:50 strikes, times, points) stays its rows'.
 */

const log = new Logger('StepItem');

/** A stored step's item, written from its rows; null for a slide. */
export const itemOfRows = (step: StepRow): string | null =>
  isQuestionStep(step) ? storedItem(questionOf(step, 0)) : null;

/** What the item says, unless the rows say it too: then theirs, as they write it (null for an empty text). */
const said = <T>(item: T, rows: T, stored: T): T => (item === rows ? stored : item);

/**
 * A step with what its item says in place of its rows'. A slide, or a question whose item
 * is still to be written, is given back as it is.
 */
export function withItem(step: StepRow): StepRow {
  if (!isQuestionStep(step) || step.item === null) return step;
  const item = readPreset(step.item, step.type);
  const rows = itemQuestionOf(questionOf(step, 0));
  const options = item && optionsOf(step, item, rows);
  if (!options) {
    // Written by a release that keeps no item, without the rollback that empties them.
    log.warn(`Question ${step.id}: its item does not match its rows, which are read instead`);
    return { ...step, item: null };
  }
  return {
    ...step,
    prompt: said(item.prompt, rows.prompt, step.prompt),
    options,
    acceptedAnswers: acceptedOf(step, item),
    config: configOf(step, item, rows),
    fields: item.fields,
  };
}

/** Its options, in the item's order, each with its own row; null when they are not the same ones. */
function optionsOf(
  step: StepRow,
  item: ItemQuestion,
  rows: ItemQuestion,
): StepRow['options'] | null {
  if (item.options.length !== rows.options.length) return null;
  const options: StepRow['options'] = [];
  for (const [orderIndex, o] of item.options.entries()) {
    const at = rows.options.findIndex((r) => r.id === o.id);
    if (at < 0) return null;
    const [row, stored] = [rows.options[at], step.options[at]];
    options.push({
      ...stored,
      orderIndex,
      text: said<string | null>(o.text, row.text, stored.text),
      alt: said<string | null>(o.picture?.alt ?? '', row.picture?.alt ?? '', stored.alt),
      isCorrect: said(o.isCorrect, row.isCorrect, stored.isCorrect),
      correctOrderIndex: said(o.correctOrderIndex, row.correctOrderIndex, stored.correctOrderIndex),
      fields: o.fields,
      ...(o.place === undefined ? {} : { place: o.place }),
    });
  }
  return options;
}

/** Its accepted answers, in the item's order, each with its row when it has one. */
function acceptedOf(step: StepRow, item: ItemQuestion): StepRow['acceptedAnswers'] {
  const rows = [...step.acceptedAnswers];
  return item.acceptedAnswers.map((text, i) => {
    const at = rows.findIndex((r) => r.text === text);
    if (at >= 0) return rows.splice(at, 1)[0];
    return {
      id: `${step.id}-${i}`,
      questionId: null,
      stepId: step.id,
      text,
      normalized: normalizeAnswer(text),
    };
  });
}

/** Its settings, those the item says changed only where the rows say otherwise. */
function configOf(step: StepRow, item: ItemQuestion, rows: ItemQuestion): Prisma.JsonValue {
  const changed = (['scoring', 'multiSelect', 'numericValue', 'numericTolerance'] as const).filter(
    (key) => item[key] !== rows[key],
  );
  if (changed.length === 0) return step.config;
  return {
    ...(step.config as Prisma.JsonObject),
    ...Object.fromEntries(changed.map((key) => [key, item[key]])),
  };
}
