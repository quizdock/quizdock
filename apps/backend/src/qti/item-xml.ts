import type { FieldValues, QtiElement, Scoring } from '@quiz-dock/contracts';

/**
 * What the interactions write and read their items with (SPECIFICATIONS-ANSWER-MODEL §5): the
 * question an item holds, the item around an interaction, its texts escaped, its parts found
 * again. Each interaction's own is in `interactions/`.
 */

/** What an item holds of a question: its text, its choices, its key, how it is graded. */
export interface ItemQuestion {
  id: string;
  /** The preset it is written by; the item itself cannot tell a true or false from a single choice. */
  type: string;
  prompt: string;
  /** `closest` ranks a room, outside the item: here it reads `standard`. */
  scoring: Exclude<Scoring, 'closest'>;
  /** Where the author sets it, whether several choices may be right. */
  multiSelect: boolean;
  numericValue: number | null;
  /** Null in a draft that has not set it. */
  numericTolerance: number | null;
  options: ItemOption[];
  /** As the author spelled them. */
  acceptedAnswers: string[];
  /** What its interaction alone has of a question. */
  fields: FieldValues;
}

export interface ItemOption {
  id: string;
  text: string;
  /** Its picture and the words for it; an empty `src` in a draft that only has the words. */
  picture: { src: string; alt: string } | null;
  isCorrect: boolean;
  correctOrderIndex: number | null;
  /** What its interaction alone has of an option. */
  fields: FieldValues;
  /** Where its other side stands in a second list, 0 first: settled by its preset, the author never sees it. */
  place?: number;
}

const NS = 'http://www.imsglobal.org/xsd/imsqtiasi_v3p0';
const TEMPLATES = 'https://purl.imsglobal.org/spec/qti/v3p0/rptemplates';
export const MATCH_CORRECT = `${TEMPLATES}/match_correct.xml`;
export const MAP_RESPONSE = `${TEMPLATES}/map_response.xml`;
/** The one response of a preset's item. */
export const RESPONSE = 'RESPONSE';

/** A QTI identifier is an NCName: an option's id (a ULID) may start with a digit. */
export const CHOICE_PREFIX = 'C_';
export const ITEM_PREFIX = 'Q_';
/** A choice's identifier: an option's id, or the identifier a game's option already goes by. */
export const choiceId = (optionId: string) =>
  optionId.startsWith(CHOICE_PREFIX) ? optionId : `${CHOICE_PREFIX}${optionId}`;
/**
 * Characters XML 1.0 cannot hold (most control characters, unpaired surrogates): an
 * author's text that carried one would make the item unreadable, and every answer to it
 * worthless. They go; a participant could not type them anyway.
 */
/* eslint-disable no-control-regex -- these are the control characters XML forbids */
const NOT_XML =
  /[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]|[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g;
/* eslint-enable no-control-regex */

/** A text as an item can hold it. */
export const cleanText = (s: string) => s.replace(NOT_XML, '');
/** A bare carriage return would be read back as a line feed. */
export const escapeText = (s: string) =>
  cleanText(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/\r/g, '&#13;');
/** An attribute's line breaks and tabs would be read back as spaces. */
export const escapeAttr = (s: string) =>
  escapeText(s).replace(/"/g, '&quot;').replace(/\n/g, '&#10;').replace(/\t/g, '&#9;');

/** A rule's outcome. */
export const setScore = (expression: string) =>
  `<qti-set-outcome-value identifier="SCORE">${expression}</qti-set-outcome-value>`;
export const ONE = '<qti-base-value base-type="float">1</qti-base-value>';
/** The answer given, in a rule. */
export const variable = `<qti-variable identifier="${RESPONSE}"/>`;
/** The right answer, in a rule. */
export const correctKey = `<qti-correct identifier="${RESPONSE}"/>`;

// ─── Writing ─────────────────────────────────────────────────────────────────

/** What an interaction says of its item: its response, its body, its rules. */
export interface Parts {
  cardinality: 'single' | 'multiple' | 'ordered';
  baseType: 'identifier' | 'string' | 'float' | 'directedPair';
  /** The correct response's values; none: the item has no key (a poll, a draft). */
  correct: string[];
  /** `qti-mapping` entries, by value. */
  mapping?: [string, number][];
  body: string;
  /** A standard template, or a processing of its own; none: a poll, never graded. */
  processing?: { template: string } | { rules: string };
}

/**
 * An item's title, which QTI requires: the prompt, or the question's id when the prompt
 * holds nothing to read (a question that is only a media, a prompt of spaces).
 */
const title = (q: ItemQuestion) => cleanText(q.prompt).trim() || q.id;

export function itemXml(q: ItemQuestion, p: Parts): string {
  const correct = p.correct.length
    ? `<qti-correct-response>${p.correct.map((v) => `<qti-value>${escapeText(v)}</qti-value>`).join('')}</qti-correct-response>`
    : '';
  const mapping = p.mapping?.length
    ? `<qti-mapping lower-bound="0" default-value="0">${p.mapping
        .map(
          ([value, mapped]) =>
            `<qti-map-entry map-key="${escapeAttr(value)}" mapped-value="${mapped}"/>`,
        )
        .join('')}</qti-mapping>`
    : '';
  const processing = !p.processing
    ? ''
    : 'template' in p.processing
      ? `<qti-response-processing template="${p.processing.template}"/>`
      : `<qti-response-processing>${p.processing.rules}</qti-response-processing>`;
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    `<qti-assessment-item xmlns="${NS}" identifier="${escapeAttr(ITEM_PREFIX + q.id)}" title="${escapeAttr(title(q))}" adaptive="false" time-dependent="false">`,
    `<qti-response-declaration identifier="${RESPONSE}" cardinality="${p.cardinality}" base-type="${p.baseType}">${correct}${mapping}</qti-response-declaration>`,
    '<qti-outcome-declaration identifier="SCORE" cardinality="single" base-type="float"><qti-default-value><qti-value>0</qti-value></qti-default-value></qti-outcome-declaration>',
    `<qti-item-body>${p.body}</qti-item-body>`,
    processing,
    '</qti-assessment-item>',
  ].join('\n');
}

/** The question, at the head of its interaction. */
export const promptXml = (q: ItemQuestion) => `<qti-prompt>${escapeText(q.prompt)}</qti-prompt>`;

/** The options as the interaction's choices. */
export const choicesXml = (q: ItemQuestion) =>
  q.options
    .map((o) => {
      const picture = o.picture
        ? `<img src="${escapeAttr(o.picture.src)}" alt="${escapeAttr(o.picture.alt)}"/>`
        : '';
      return `<qti-simple-choice identifier="${escapeAttr(choiceId(o.id))}">${escapeText(o.text)}${picture}</qti-simple-choice>`;
    })
    .join('');

// ─── Reading back ────────────────────────────────────────────────────────────

export const all = (e: QtiElement | undefined, name: string): QtiElement[] =>
  (e?.children ?? []).flatMap((c) => [...(c.name === name ? [c] : []), ...all(c, name)]);
export const first = (e: QtiElement | undefined, name: string) => all(e, name)[0];

/** The parts of an item its preset reads its own fields in. */
export interface ItemParts {
  body: QtiElement | undefined;
  processing: QtiElement | undefined;
  /** The correct response's values. */
  correct: string[];
}

export const scoringByTemplate = (processing: QtiElement | undefined): ItemQuestion['scoring'] =>
  !processing || processing.attributes.template === MATCH_CORRECT ? 'standard' : 'partial';

/** Its prompt, in the interaction or in the text before it. */
export const promptIn = (body: QtiElement | undefined, element: 'qti-prompt' | 'p') =>
  first(body, element)?.text ?? '';

/** The options as the item writes them; their part in the key is their interaction's to say. */
export const optionsIn = (
  body: QtiElement | undefined,
  key: (identifier: string) => Pick<ItemOption, 'isCorrect' | 'correctOrderIndex'>,
): ItemOption[] =>
  all(body, 'qti-simple-choice').map((c) => {
    const identifier = c.attributes.identifier ?? '';
    const img = first(c, 'img')?.attributes;
    return {
      id: identifier.slice(CHOICE_PREFIX.length),
      text: c.text,
      picture: img ? { src: img.src ?? '', alt: img.alt ?? '' } : null,
      fields: {},
      ...key(identifier),
    };
  });
