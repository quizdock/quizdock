import {
  OPTIONS_MAX,
  OPTIONS_MIN,
  type QtiResponseValue,
  type QuestionTypeName,
} from '@quiz-dock/contracts';
import { type ContentIssue, ItemContent, type ItemPicture } from './item-markdown';
import { choiceId, type ItemOption, type ItemQuestion, RESPONSE } from './item-xml';
import { qtiRuntime } from './qti-runtime';
import { descendants, isElement, plainText, type XmlElement } from './xml-tree';

/**
 * What the interactions read another tool's item with (SPECIFICATIONS-ANSWER-MODEL §8 quater,
 * 4b): its choices, its key, and how it grades, found by trying the same answers on it and on
 * the question it would become. Each interaction's own reading is in `interactions/`.
 */

/** Why an item is not imported. */
export const QTI_LEFT_REASONS = [
  // Its content.
  'formula',
  'table',
  'random',
  'sound_or_video',
  'picture',
  'media_missing',
  // Its shape.
  'unreadable',
  'interaction',
  'several',
  'no_question',
  'shared_text',
  'steps',
  'choices',
  'choice_pictures',
  'partial_order',
  'pairs',
  'no_answer',
  'too_long',
] as const satisfies readonly (ContentIssue | string)[];
export type QtiLeftReason = (typeof QTI_LEFT_REASONS)[number];

/** What changed in how a question is graded. */
export const QTI_CHANGES = [
  'answer_worth',
  'weights',
  'order_share',
  'pair_share',
  'tolerance',
  'grading',
] as const;
export interface QtiChange {
  code: (typeof QTI_CHANGES)[number];
  /** `answer_worth`: the answer, and the share of the points it earned, in percent. */
  answer?: string;
  percent?: number;
}

/** A question read from an item: its preset's, its pictures by the names the item gives. */
export interface ImportedItem {
  question: ItemQuestion & { type: QuestionTypeName };
  /** The question's own picture. */
  picture: ItemPicture | null;
  explanation: string | null;
  changes: QtiChange[];
}
export type ItemImport =
  | { title: string; imported: ImportedItem }
  | { title: string; left: QtiLeftReason; interaction?: string };

/** An item that cannot be asked as it is, and why. */
export class Left extends Error {
  constructor(
    readonly reason: QtiLeftReason,
    readonly interaction?: string,
  ) {
    super(reason);
  }
}

/** Another tool's item, as an interaction reads it. */
export interface ForeignItem {
  /** What grades it, for the engine. */
  xml: string;
  root: XmlElement;
  interaction: XmlElement;
  /** Its response's identifier and declaration. */
  response: string;
  declared: XmlElement;
  /** It says it is graded, whether or not the engine reads how. */
  graded: boolean;
  id: string;
  /** A question as its own item, to try the same answers on. */
  write: (question: ItemQuestion) => string | null;
}
/** The question it becomes, and what of its grading changes. */
export type Read = Pick<ImportedItem, 'question' | 'changes'>;

/** A question of a type, nothing in it yet. */
export const empty = (type: QuestionTypeName): ImportedItem['question'] => ({
  id: 'import',
  type,
  prompt: '',
  scoring: 'standard',
  multiSelect: false,
  numericValue: null,
  numericTolerance: null,
  options: [],
  acceptedAnswers: [],
  fields: {},
});

/** The key the item gives, as its values. */
export const correctOf = (item: ForeignItem): string[] =>
  descendants(item.declared)
    .filter((e) => e.name === 'qti-correct-response')
    .flatMap((e) => e.children.filter(isElement))
    .map((v) => plainText(v).trim());

/** The answers' scores on the item, as shares of the best one; null when it tells none apart. */
export function creditsOf(
  item: ForeignItem,
  answers: readonly QtiResponseValue[],
): (number | null)[] | null {
  const scores = answers.map((answer) => {
    const graded = qtiRuntime.score(item.xml, { [item.response]: answer });
    // An answer the item does not take (one pick too many) tells nothing of its grading.
    return graded.accepted ? graded.score : null;
  });
  const best = Math.max(0, ...scores.map((s) => s ?? 0));
  return best > 0 ? scores.map((s) => (s === null ? null : Math.max(0, s) / best)) : null;
}

/** How far a question's grading is from the item's, on the same answers. */
export function distance(
  item: ForeignItem,
  question: ItemQuestion,
  answers: readonly QtiResponseValue[],
  credits: readonly (number | null)[],
): number {
  const xml = item.write(question);
  if (!xml) return Number.POSITIVE_INFINITY;
  return answers.reduce<number>((sum, answer, i) => {
    const credit = credits[i];
    if (credit === null) return sum;
    return sum + Math.abs(qtiRuntime.score(xml, { [RESPONSE]: answer }).credit - credit);
  }, 0);
}
/** Below it, two gradings are the same. */
export const SAME = 1e-6;

/** The nearest of a question's gradings to the item's, and whether it is the same. */
export function nearest(
  item: ForeignItem,
  candidates: readonly ImportedItem['question'][],
  answers: readonly { theirs: QtiResponseValue; ours: QtiResponseValue }[],
  credits: readonly (number | null)[],
): { question: ImportedItem['question']; same: boolean } {
  const ours = answers.map((a) => a.ours);
  const [best] = candidates
    .map((question) => ({ question, off: distance(item, question, ours, credits) }))
    .sort((a, b) => a.off - b.off);
  return { question: best.question, same: best.off < SAME };
}

/** The choices as options, shuffled once when the item asked for it: they are then shown as they are. */
export function choicesOf(
  item: ForeignItem,
): Pick<ItemOption, 'id' | 'text' | 'picture' | 'fields'>[] {
  const elements = item.interaction.children
    .filter(isElement)
    .filter((e) => e.name === 'qti-simple-choice');
  if (elements.length < OPTIONS_MIN || elements.length > OPTIONS_MAX) throw new Left('choices');
  const choices = elements.map((e) => {
    const content = new ItemContent();
    const text = content.line(e.children);
    if (content.pictures.length > 1) throw new Left('choice_pictures');
    return {
      id: e.attributes.identifier ?? '',
      text,
      picture: content.pictures[0] ?? null,
      fixed: e.attributes.fixed === 'true',
    };
  });
  const shuffled =
    item.interaction.attributes.shuffle === 'true'
      ? shuffle(
          choices.filter((c) => !c.fixed),
          item.id,
        )
      : null;
  return choices.map((c) => {
    const { id, text, picture } = shuffled && !c.fixed ? shuffled.shift()! : c;
    return { id, text, picture, fields: {} };
  });
}

/** The same order each time for an item: importing a file twice gives the same quiz. */
function shuffle<T>(values: readonly T[], seed: string): T[] {
  let state = [...seed].reduce((h, c) => (Math.imul(h, 31) + c.charCodeAt(0)) >>> 0, 7);
  const out = [...values];
  for (let i = out.length - 1; i > 0; i--) {
    state = (Math.imul(state, 1103515245) + 12345) >>> 0;
    const j = (state >>> 8) % (i + 1);
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/** Choices given, by their names there and here. */
export const both = (ids: readonly string[], several: boolean) => ({
  theirs: several ? [...ids] : ids[0],
  ours: several ? ids.map(choiceId) : choiceId(ids[0]),
});

export const idsOf = (choices: readonly { id: string }[]) => choices.map((c) => c.id);
