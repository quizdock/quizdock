import {
  type Capabilities,
  type QtiResponseValue,
  type Scoring,
  capabilitiesOf,
} from '@quiz-dock/contracts';
import type { AnswerValue, SnapshotOption, SnapshotQuestion } from '../game/game.types';
import { QUIZDOCK_OPERATORS } from './quizdock-operators';

/**
 * Today's questions as QTI 3 items (SPECIFICATIONS-ANSWER-MODEL §5, lot 1): written from
 * a question's rows, as its type's preset says, so the engine grades every question
 * through QTI before the items are stored. It reads the capabilities, never a type's name.
 */

const NS = 'http://www.imsglobal.org/xsd/imsqtiasi_v3p0';
const TEMPLATES = 'https://purl.imsglobal.org/spec/qti/v3p0/rptemplates';
/** The one response of an item written from a question. */
export const RESPONSE = 'RESPONSE';

/** A QTI identifier is an NCName: an option's id (a ULID) may start with a digit. */
const choiceId = (optionId: string) => `C_${optionId}`;

/**
 * Characters XML 1.0 cannot hold (most control characters, unpaired surrogates): an
 * author's text that carried one would make the item unreadable, and every answer to it
 * worthless. They go; a participant could not type them anyway.
 */
/* eslint-disable no-control-regex -- these are the control characters XML forbids */
const NOT_XML =
  /[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]|[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g;
/* eslint-enable no-control-regex */

const clean = (s: string) => s.replace(NOT_XML, '');
const escapeText = (s: string) =>
  clean(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const escapeAttr = (s: string) => escapeText(s).replace(/"/g, '&quot;');

const value = (baseType: string, v: string) =>
  `<qti-base-value base-type="${baseType}">${escapeText(v)}</qti-base-value>`;
const setScore = (expression: string) =>
  `<qti-set-outcome-value identifier="SCORE">${expression}</qti-set-outcome-value>`;
const ONE = value('float', '1');
const variable = `<qti-variable identifier="${RESPONSE}"/>`;

interface Parts {
  cardinality: 'single' | 'multiple' | 'ordered';
  baseType: 'identifier' | 'string' | 'float';
  /** The correct response's values; none: the item has no key (a poll, a draft). */
  correct: string[];
  /** `qti-mapping` entries, by value. */
  mapping?: Record<string, number>;
  body: string;
  /** A standard template's file name, or a processing of its own; none: nothing graded. */
  processing?: { template: string } | { rules: string };
}

/**
 * An item's title, which QTI requires: the prompt, or the question's id when the prompt
 * holds nothing to read (a question that is only a media, a prompt of spaces).
 */
const title = (q: SnapshotQuestion) => clean(q.prompt).trim() || q.id;

function item(q: SnapshotQuestion, p: Parts): string {
  const correct = p.correct.length
    ? `<qti-correct-response>${p.correct.map((v) => `<qti-value>${escapeText(v)}</qti-value>`).join('')}</qti-correct-response>`
    : '';
  const mapping = p.mapping
    ? `<qti-mapping lower-bound="0" default-value="0">${Object.entries(p.mapping)
        .map(
          ([key, mapped]) =>
            `<qti-map-entry map-key="${escapeAttr(key)}" mapped-value="${mapped}"/>`,
        )
        .join('')}</qti-mapping>`
    : '';
  const processing = !p.processing
    ? ''
    : 'template' in p.processing
      ? `<qti-response-processing template="${TEMPLATES}/${p.processing.template}"/>`
      : `<qti-response-processing>${p.processing.rules}</qti-response-processing>`;
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    `<qti-assessment-item xmlns="${NS}" identifier="Q_${escapeAttr(q.id)}" title="${escapeAttr(title(q))}" adaptive="false" time-dependent="false">`,
    `<qti-response-declaration identifier="${RESPONSE}" cardinality="${p.cardinality}" base-type="${p.baseType}">${correct}${mapping}</qti-response-declaration>`,
    '<qti-outcome-declaration identifier="SCORE" cardinality="single" base-type="float"><qti-default-value><qti-value>0</qti-value></qti-default-value></qti-outcome-declaration>',
    `<qti-item-body>${p.body}</qti-item-body>`,
    processing,
    '</qti-assessment-item>',
  ].join('\n');
}

const prompt = (q: SnapshotQuestion) => `<qti-prompt>${escapeText(q.prompt)}</qti-prompt>`;

function choiceContent(o: SnapshotOption): string {
  if (o.media)
    return `<img src="${escapeAttr(o.media.url)}" alt="${escapeAttr(o.media.alt ?? '')}"/>`;
  return escapeText(o.text ?? '');
}
const choices = (q: SnapshotQuestion) =>
  q.options
    .map(
      (o) =>
        `<qti-simple-choice identifier="${escapeAttr(choiceId(o.id))}">${choiceContent(o)}</qti-simple-choice>`,
    )
    .join('');

/** Choosing options: one (`match_correct`), or several, all or nothing or each one counted. */
function pickItem(q: SnapshotQuestion, caps: Capabilities, scoring: Scoring): string {
  const right = q.options.filter((o) => o.isCorrect).map((o) => choiceId(o.id));
  const several = caps.severalRight;
  const body = `<qti-choice-interaction response-identifier="${RESPONSE}" max-choices="${several ? 0 : 1}">${prompt(q)}${choices(q)}</qti-choice-interaction>`;
  // A poll has no key, nor a draft without a right option: answers counted, never graded.
  if (!caps.graded || right.length === 0) {
    return item(q, {
      cardinality: several ? 'multiple' : 'single',
      baseType: 'identifier',
      correct: [],
      body,
    });
  }
  if (!several) {
    return item(q, {
      cardinality: 'single',
      baseType: 'identifier',
      correct: right.slice(0, 1),
      body,
      processing: { template: 'match_correct.xml' },
    });
  }
  // `partial`: each right tick earns one, each wrong tick takes one back, never below 0.
  const partial = scoring === 'partial';
  return item(q, {
    cardinality: 'multiple',
    baseType: 'identifier',
    correct: right,
    ...(partial
      ? {
          mapping: Object.fromEntries(q.options.map((o) => [choiceId(o.id), o.isCorrect ? 1 : -1])),
        }
      : {}),
    body,
    processing: { template: partial ? 'map_response.xml' : 'match_correct.xml' },
  });
}

/** Ordering the options: the whole sequence, or (`partial`) one for each in its place. */
function orderItem(q: SnapshotQuestion, scoring: Scoring): string {
  const placed = q.options.every((o) => o.correctOrderIndex !== null);
  const correct = placed
    ? [...q.options]
        .sort((a, b) => a.correctOrderIndex! - b.correctOrderIndex!)
        .map((o) => choiceId(o.id))
    : [];
  const body = `<qti-order-interaction response-identifier="${RESPONSE}">${prompt(q)}${choices(q)}</qti-order-interaction>`;
  const inPlace = correct
    .map(
      (_, i) =>
        `<qti-response-condition><qti-response-if><qti-match><qti-index n="${i + 1}">${variable}</qti-index><qti-index n="${i + 1}"><qti-correct identifier="${RESPONSE}"/></qti-index></qti-match>${setScore(`<qti-sum><qti-variable identifier="SCORE"/>${ONE}</qti-sum>`)}</qti-response-if></qti-response-condition>`,
    )
    .join('');
  return item(q, {
    cardinality: 'ordered',
    baseType: 'identifier',
    correct,
    body,
    ...(correct.length
      ? {
          processing:
            scoring === 'partial' ? { rules: inPlace } : { template: 'match_correct.xml' },
        }
      : {}),
  });
}

/** A typed value: its base type is the response declaration's. */
const entry = `<p><qti-text-entry-interaction response-identifier="${RESPONSE}"/></p>`;

/**
 * A text among the accepted ones, as QuizDock compares texts (`quizdock.normalize`);
 * `lenient` takes one within a typo or two (`quizdock.nearMember`).
 */
function textItem(q: SnapshotQuestion, scoring: Scoring): string {
  // An accepted answer that normalises to nothing (a lone accent) accepts nothing: QTI
  // reads an empty text as no value, and the first one left is the declared key.
  const accepted = q.acceptedAnswersNormalized.map(clean).filter((t) => t !== '');
  const normalized = `<qti-custom-operator class="${QUIZDOCK_OPERATORS.normalize}">${variable}</qti-custom-operator>`;
  const texts = `<qti-multiple>${accepted.map((t) => value('string', t)).join('')}</qti-multiple>`;
  const near =
    scoring === 'lenient'
      ? `<qti-response-else-if><qti-custom-operator class="${QUIZDOCK_OPERATORS.nearMember}">${normalized}${texts}</qti-custom-operator>${setScore(ONE)}</qti-response-else-if>`
      : '';
  const rules = `<qti-response-condition><qti-response-if><qti-member>${normalized}${texts}</qti-member>${setScore(ONE)}</qti-response-if>${near}</qti-response-condition>`;
  return item(q, {
    cardinality: 'single',
    baseType: 'string',
    correct: accepted.slice(0, 1),
    body: `<p>${escapeText(q.prompt)}</p>${entry}`,
    ...(accepted.length ? { processing: { rules } } : {}),
  });
}

/** A number within the tolerance of the target (`closest` ranks the room at the reveal, apart). */
function numberItem(q: SnapshotQuestion): string {
  const target = q.numericValue;
  const tolerance = q.numericTolerance ?? 0;
  const mode =
    tolerance > 0 ? `tolerance-mode="absolute" tolerance="${tolerance}"` : 'tolerance-mode="exact"';
  const rules = `<qti-response-condition><qti-response-if><qti-equal ${mode}>${variable}<qti-correct identifier="${RESPONSE}"/></qti-equal>${setScore(ONE)}</qti-response-if></qti-response-condition>`;
  return item(q, {
    cardinality: 'single',
    baseType: 'float',
    correct: target === null ? [] : [String(target)],
    body: `<p>${escapeText(q.prompt)}</p>${entry}`,
    ...(target === null ? {} : { processing: { rules } }),
  });
}

/** A question's QTI item, by its answer mode; null for a step that takes no answer. */
export function questionItem(q: SnapshotQuestion): string | null {
  const caps = capabilitiesOf(q.type, { multiSelect: q.multiSelect });
  const scoring: Scoring = q.scoring ?? 'standard';
  if (caps.answerMode === 'pick') return pickItem(q, caps, scoring);
  if (caps.answerMode === 'order') return orderItem(q, scoring);
  if (caps.answerMode === 'input')
    return caps.inputType === 'number' ? numberItem(q) : textItem(q, scoring);
  return null;
}

/** A participant's answer as the item's response: options by their QTI identifiers. */
export function responseOf(q: SnapshotQuestion, answer: AnswerValue): QtiResponseValue {
  const caps = capabilitiesOf(q.type, { multiSelect: q.multiSelect });
  if (!caps.options) return answer;
  const named = (v: unknown) => (typeof v === 'string' ? choiceId(v) : (v as string));
  return Array.isArray(answer) ? answer.map(named) : named(answer);
}
