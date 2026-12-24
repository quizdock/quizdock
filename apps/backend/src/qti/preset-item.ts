import {
  type Capabilities,
  type FieldValues,
  type QtiElement,
  type Scoring,
  capabilitiesOf,
  normalizeAnswer,
  scoringsOf,
  stepTypes,
  textField,
} from '@quiz-dock/contracts';
import { qtiRuntime } from './qti-runtime';
import { QUIZDOCK_OPERATORS } from './quizdock-operators';

/**
 * QuizDock's presets (SPECIFICATIONS-ANSWER-MODEL §5): each of today's question types as
 * one QTI 3 item, written and read back here, one entry per interaction. What is written is read back
 * the same (§8 bis), a draft's missing parts included. Both read the capabilities, never
 * a type's name.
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
const MATCH_CORRECT = `${TEMPLATES}/match_correct.xml`;
const MAP_RESPONSE = `${TEMPLATES}/map_response.xml`;
/** The one response of a preset's item. */
export const RESPONSE = 'RESPONSE';

/** A QTI identifier is an NCName: an option's id (a ULID) may start with a digit. */
const CHOICE = 'C_';
const ITEM = 'Q_';
/** A choice's identifier: an option's id, or the identifier a game's option already goes by. */
export const choiceId = (optionId: string) =>
  optionId.startsWith(CHOICE) ? optionId : `${CHOICE}${optionId}`;
/** The other side of a pair, by its place in its column: its name says nothing of its pair. */
export const matchId = (place: number) => `M_${place + 1}`;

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
const escapeText = (s: string) =>
  cleanText(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/\r/g, '&#13;');
/** An attribute's line breaks and tabs would be read back as spaces. */
const escapeAttr = (s: string) =>
  escapeText(s).replace(/"/g, '&quot;').replace(/\n/g, '&#10;').replace(/\t/g, '&#9;');

const setScore = (expression: string) =>
  `<qti-set-outcome-value identifier="SCORE">${expression}</qti-set-outcome-value>`;
const ONE = '<qti-base-value base-type="float">1</qti-base-value>';
const variable = `<qti-variable identifier="${RESPONSE}"/>`;
const key = `<qti-correct identifier="${RESPONSE}"/>`;

// ─── Writing ─────────────────────────────────────────────────────────────────

interface Parts {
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

function item(q: ItemQuestion, p: Parts): string {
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
    `<qti-assessment-item xmlns="${NS}" identifier="${escapeAttr(ITEM + q.id)}" title="${escapeAttr(title(q))}" adaptive="false" time-dependent="false">`,
    `<qti-response-declaration identifier="${RESPONSE}" cardinality="${p.cardinality}" base-type="${p.baseType}">${correct}${mapping}</qti-response-declaration>`,
    '<qti-outcome-declaration identifier="SCORE" cardinality="single" base-type="float"><qti-default-value><qti-value>0</qti-value></qti-default-value></qti-outcome-declaration>',
    `<qti-item-body>${p.body}</qti-item-body>`,
    processing,
    '</qti-assessment-item>',
  ].join('\n');
}

const prompt = (q: ItemQuestion) => `<qti-prompt>${escapeText(q.prompt)}</qti-prompt>`;

const choices = (q: ItemQuestion) =>
  q.options
    .map((o) => {
      const picture = o.picture
        ? `<img src="${escapeAttr(o.picture.src)}" alt="${escapeAttr(o.picture.alt)}"/>`
        : '';
      return `<qti-simple-choice identifier="${escapeAttr(choiceId(o.id))}">${escapeText(o.text)}${picture}</qti-simple-choice>`;
    })
    .join('');

/** Choosing options: one (`match_correct`), or several, all or nothing or each one counted. */
function choiceItem(q: ItemQuestion, caps: Capabilities): string {
  const several = caps.severalRight;
  const parts: Parts = {
    cardinality: several ? 'multiple' : 'single',
    baseType: 'identifier',
    correct: [],
    body: `<qti-choice-interaction response-identifier="${RESPONSE}" max-choices="${several ? 0 : 1}">${prompt(q)}${choices(q)}</qti-choice-interaction>`,
  };
  // A poll has no key: its answers are counted, never graded.
  if (!caps.graded) return item(q, parts);
  // `partial`: each right tick earns one, each wrong tick takes one back, never below 0.
  const partial = q.scoring === 'partial';
  return item(q, {
    ...parts,
    correct: q.options.filter((o) => o.isCorrect).map((o) => choiceId(o.id)),
    ...(partial ? { mapping: q.options.map((o) => [choiceId(o.id), o.isCorrect ? 1 : -1]) } : {}),
    processing: { template: partial ? MAP_RESPONSE : MATCH_CORRECT },
  });
}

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
        `<qti-response-condition><qti-response-if><qti-match><qti-index n="${i + 1}">${variable}</qti-index><qti-index n="${i + 1}">${key}</qti-index></qti-match>${setScore(`<qti-sum><qti-variable identifier="SCORE"/>${ONE}</qti-sum>`)}</qti-response-if></qti-response-condition>`,
    )
    .join('');
  return item(q, {
    cardinality: 'ordered',
    baseType: 'identifier',
    correct,
    body: `<qti-order-interaction response-identifier="${RESPONSE}">${prompt(q)}${choices(q)}</qti-order-interaction>`,
    processing: q.scoring === 'partial' ? { rules: inPlace } : { template: MATCH_CORRECT },
  });
}

/**
 * The places of a match's second side, by pair: mixed once, when it is written, so that
 * every screen shows the same order. Never each in front of its own, except between two:
 * always crossed would tell the answer.
 */
export function mixedPlaces(count: number, random: () => number = Math.random): number[] {
  const places = Array.from({ length: count }, (_, i) => i);
  do {
    for (let i = count - 1; i > 0; i -= 1) {
      const j = Math.floor(random() * (i + 1));
      [places[i], places[j]] = [places[j], places[i]];
    }
  } while (count > 2 && places.every((place, i) => place === i));
  return places;
}

/**
 * Two lists whose items go in pairs, one to one: every pair, or (`partial`) one for each
 * right pair, a wrong one earning nothing. The second list is in the order its places say.
 */
function matchItem(q: ItemQuestion): string {
  const pairs = q.options.map((o, i) => ({
    id: o.id,
    text: o.text,
    other: textField(o.fields, 'match'),
    place: o.place ?? i,
  }));
  const associable = (id: string, text: string) =>
    `<qti-simple-associable-choice identifier="${escapeAttr(id)}" match-max="1">${escapeText(text)}</qti-simple-associable-choice>`;
  const set = (choices: string[]) =>
    `<qti-simple-match-set>${choices.join('')}</qti-simple-match-set>`;
  const correct = pairs.map((o) => `${choiceId(o.id)} ${matchId(o.place)}`);
  const partial = q.scoring === 'partial';
  return item(q, {
    cardinality: 'multiple',
    baseType: 'directedPair',
    correct,
    ...(partial ? { mapping: correct.map((pair) => [pair, 1]) } : {}),
    body: `<qti-match-interaction response-identifier="${RESPONSE}" max-associations="${pairs.length}">${prompt(q)}${set(
      pairs.map((o) => associable(choiceId(o.id), o.text)),
    )}${set(
      [...pairs]
        .sort((a, b) => a.place - b.place)
        .map((o) => associable(matchId(o.place), o.other)),
    )}</qti-match-interaction>`,
    processing: { template: partial ? MAP_RESPONSE : MATCH_CORRECT },
  });
}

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
  return item(q, {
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
  return item(q, {
    cardinality: 'single',
    baseType: 'float',
    correct: q.numericValue === null ? [] : [String(q.numericValue)],
    body: typed(q),
    processing: {
      rules: `<qti-response-condition><qti-response-if><qti-equal ${mode}>${variable}${key}</qti-equal>${setScore(ONE)}</qti-response-if></qti-response-condition>`,
    },
  });
}

// ─── Reading back ────────────────────────────────────────────────────────────

const all = (e: QtiElement | undefined, name: string): QtiElement[] =>
  (e?.children ?? []).flatMap((c) => [...(c.name === name ? [c] : []), ...all(c, name)]);
const first = (e: QtiElement | undefined, name: string) => all(e, name)[0];

/** The parts of an item its preset reads its own fields in. */
interface ItemParts {
  body: QtiElement | undefined;
  processing: QtiElement | undefined;
  /** The correct response's values. */
  correct: string[];
}

const scoringByTemplate = (processing: QtiElement | undefined): ItemQuestion['scoring'] =>
  !processing || processing.attributes.template === MATCH_CORRECT ? 'standard' : 'partial';

/** Its prompt, in the interaction or in the text before it. */
const promptIn = (body: QtiElement | undefined, element: 'qti-prompt' | 'p') =>
  first(body, element)?.text ?? '';

/** The options as the item writes them; their part in the key is their interaction's to say. */
const optionsIn = (
  body: QtiElement | undefined,
  key: (identifier: string) => Pick<ItemOption, 'isCorrect' | 'correctOrderIndex'>,
): ItemOption[] =>
  all(body, 'qti-simple-choice').map((c) => {
    const identifier = c.attributes.identifier ?? '';
    const img = first(c, 'img')?.attributes;
    return {
      id: identifier.slice(CHOICE.length),
      text: c.text,
      picture: img ? { src: img.src ?? '', alt: img.alt ?? '' } : null,
      fields: {},
      ...key(identifier),
    };
  });

/** The pairs of a match, each by its first side, in that side's order. */
function pairsIn({ body, correct }: ItemParts): ItemOption[] {
  const [lefts = [], rights = []] = all(body, 'qti-simple-match-set').map((set) =>
    all(set, 'qti-simple-associable-choice'),
  );
  const pairOf = new Map(correct.map((pair) => pair.split(' ') as [string, string]));
  return lefts.map((left) => {
    const identifier = left.attributes.identifier ?? '';
    const place = rights.findIndex((r) => r.attributes.identifier === pairOf.get(identifier));
    const other = rights[place]?.text;
    const fields: FieldValues = other ? { match: other } : {};
    return {
      id: identifier.slice(CHOICE.length),
      text: left.text,
      picture: null,
      isCorrect: false,
      correctOrderIndex: null,
      fields,
      place,
    };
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

// ─── One preset per interaction ──────────────────────────────────────────────

/** How an interaction's questions are written as items, and read back. */
export interface Preset {
  write: (q: ItemQuestion, caps: Capabilities) => string | null;
  /** What the item says of the question; what is left out is empty. */
  read: (parts: ItemParts, caps: Capabilities) => Partial<ItemQuestion>;
  /** What it settles by itself when the author writes the question, once: an order drawn. */
  settle?: (q: ItemQuestion) => ItemQuestion;
}

const BUILT_IN: Record<'choice' | 'order' | 'textEntry' | 'match', Preset> = {
  choice: {
    write: choiceItem,
    read: ({ body, processing, correct }) => ({
      prompt: promptIn(body, 'qti-prompt'),
      scoring: scoringByTemplate(processing),
      options: optionsIn(body, (id) => ({
        isCorrect: correct.includes(id),
        correctOrderIndex: null,
      })),
    }),
  },
  order: {
    write: orderItem,
    read: ({ body, processing, correct }) => ({
      prompt: promptIn(body, 'qti-prompt'),
      scoring: scoringByTemplate(processing),
      options: optionsIn(body, (id) => ({
        isCorrect: false,
        correctOrderIndex: correct.includes(id) ? correct.indexOf(id) : null,
      })),
    }),
  },
  match: {
    settle: (q) => {
      const places = mixedPlaces(q.options.length);
      return { ...q, options: q.options.map((o, i) => ({ ...o, place: places[i] })) };
    },
    write: matchItem,
    read: (parts) => ({
      prompt: promptIn(parts.body, 'qti-prompt'),
      scoring: scoringByTemplate(parts.processing),
      options: pairsIn(parts),
    }),
  },
  // A typed answer, by what is typed.
  textEntry: {
    write: (q, caps) => (caps.baseType === 'float' ? numberItem(q) : textItem(q)),
    read: (parts, caps) => (caps.baseType === 'float' ? numberIn(parts) : textIn(parts)),
  },
};

const presets = new Map<string, Preset>(Object.entries(BUILT_IN));

/** Adds an interaction's preset; one already taken is refused. */
export function registerPreset(interaction: string, preset: Preset): void {
  if (presets.has(interaction)) {
    throw new Error(`interaction: "${interaction}" already has a preset`);
  }
  presets.set(interaction, preset);
}

const presetOf = (caps: Capabilities) => presets.get(caps.interaction ?? '');

/** A question as its preset's item, by its interaction; null for a step that takes no answer. */
export function writePreset(q: ItemQuestion): string | null {
  const caps = capabilitiesOf(q.type, { multiSelect: q.multiSelect });
  return presetOf(caps)?.write(q, caps) ?? null;
}

/** A question as its author just wrote it, with what its interaction settles by itself. */
export function settlePreset(q: ItemQuestion): ItemQuestion {
  return presetOf(capabilitiesOf(q.type, { multiSelect: q.multiSelect }))?.settle?.(q) ?? q;
}

/**
 * An item as the question of a type, or null when it is not that type's preset: another
 * tool's item, one edited by hand. Recognised by writing it again, to the byte, so that
 * a question read here never loses a part of its item.
 */
export function readPreset(xml: string, type: string): ItemQuestion | null {
  const root = qtiRuntime.read(xml);
  if (root?.name !== 'qti-assessment-item') return null;
  const q = questionIn(root, type);
  return writePreset(q) === xml ? q : null;
}

function questionIn(root: QtiElement, type: string): ItemQuestion {
  const declaration = first(root, 'qti-response-declaration');
  const configurable = stepTypes.get(type)?.options?.severalRight === 'configurable';
  const multiSelect = configurable && declaration?.attributes.cardinality === 'multiple';
  const caps = capabilitiesOf(type, { multiSelect });
  const parts: ItemParts = {
    body: first(root, 'qti-item-body'),
    processing: first(root, 'qti-response-processing'),
    correct: all(first(declaration, 'qti-correct-response'), 'qti-value').map((v) => v.text),
  };
  return {
    id: (root.attributes.identifier ?? '').slice(ITEM.length),
    type,
    prompt: '',
    scoring: 'standard',
    multiSelect,
    numericValue: null,
    numericTolerance: null,
    options: [],
    acceptedAnswers: [],
    fields: {},
    ...presetOf(caps)?.read(parts, caps),
  };
}

/** The scoring an item says: one its type offers, `closest` left to the room. */
export function itemScoring(
  type: string,
  multiSelect: boolean,
  scoring: Scoring | undefined,
): ItemQuestion['scoring'] {
  if (!scoring || scoring === 'closest') return 'standard';
  return scoringsOf(type, { multiSelect }).includes(scoring) ? scoring : 'standard';
}
