import {
  ACCEPTED_ANSWERS_MAX,
  IMAGE_CHOICE_OPTION_COUNTS,
  OPTIONS_MAX,
  OPTIONS_MIN,
  capabilitiesOf,
  normalizeAnswer,
  type QtiResponseValue,
  type QuestionTypeName,
} from '@quiz-dock/contracts';
import { ContentError, type ContentIssue, ItemContent, type ItemPicture } from './item-markdown';
import {
  choiceId,
  type ItemOption,
  type ItemQuestion,
  matchId,
  RESPONSE,
  writePreset,
} from './preset-item';
import { qtiRuntime } from './qti-runtime';
import {
  childNamed,
  descendants,
  isElement,
  plainText,
  readXml,
  writeXml,
  type XmlElement,
  type XmlNode,
} from './xml-tree';

/**
 * Another tool's QTI 3 item as a question of QuizDock's (SPECIFICATIONS-ANSWER-MODEL §8
 * quater, 4b): an ordinary question, edited like any other, or the reason why it cannot
 * be asked as it is. How the item grades is not read in its rules, which take many
 * forms: the engine grades the same answers on the item and on the question it would
 * become, and what differs is said.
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

class Left extends Error {
  constructor(
    readonly reason: QtiLeftReason,
    readonly interaction?: string,
  ) {
    super(reason);
  }
}

/** An interaction's QTI name (`qti-text-entry-interaction`), as the engine says it. */
const kindOf = (e: XmlElement) =>
  e.name
    .replace(/^qti-|-interaction$/g, '')
    .replace(/-(\w)/g, (_, letter: string) => letter.toUpperCase());

/** Reads an item; never throws for what it holds. */
export function importItem(xml: string): ItemImport {
  const root = readXml(xml);
  if (root?.name !== 'qti-assessment-item') return { title: '', left: 'unreadable' };
  const title = (root.attributes.title ?? '').trim();
  try {
    return { title, imported: read(root) };
  } catch (err) {
    if (err instanceof Left) {
      return {
        title,
        left: err.reason,
        ...(err.interaction ? { interaction: err.interaction } : {}),
      };
    }
    if (err instanceof ContentError) return { title, left: err.issue };
    throw err;
  }
}

function read(root: XmlElement): ImportedItem {
  const body = childNamed(root, 'qti-item-body');
  const inside = body ? descendants(body) : [];
  const interactions = inside.filter((e) => e.name.endsWith('-interaction'));
  if (!body || interactions.length === 0) throw new Left('no_question');
  if (interactions.length > 1) throw new Left('several');
  const [interaction] = interactions;
  const reader = READERS[kindOf(interaction)];
  if (!reader) throw new Left('interaction', kindOf(interaction));
  if (root.attributes.adaptive === 'true') throw new Left('steps');
  const names = new Set(descendants(root).map((e) => e.name));
  if (names.has('qti-template-declaration')) throw new Left('random');
  if (names.has('qti-assessment-stimulus-ref')) throw new Left('shared_text');
  const readable = gradable(root, interaction);
  if (readable === null) throw new Left('unreadable');

  const declared = root.children
    .filter(isElement)
    .find(
      (e) =>
        e.name === 'qti-response-declaration' &&
        e.attributes.identifier === interaction.attributes['response-identifier'],
    );
  if (!declared) throw new Left('unreadable');
  const item: Item = {
    xml: readable,
    root,
    interaction,
    response: declared.attributes.identifier,
    declared,
    graded: names.has('qti-response-processing'),
    id: root.attributes.identifier ?? '',
  };
  const { question, changes } = reader.read(item);

  // The question is all its text, its interaction's prompt where the interaction stands.
  const content = new ItemContent((e) =>
    reader.gap ? gapIn(body, e) : (childNamed(e, 'qti-prompt')?.children ?? []),
  );
  const prompt = content.blocks(body.children);
  if (content.pictures.length > 1) throw new Left('picture');
  const [picture] = content.pictures;
  // The answers of an image choice take its picture's place.
  if (picture && question.options.some((o) => o.picture)) throw new Left('choice_pictures');
  return {
    question: { ...question, prompt: prompt || (picture ? '' : (root.attributes.title ?? '')) },
    picture: picture ?? null,
    explanation: explanationOf(root),
    changes,
  };
}

/** What of an interaction has a part in its grading. */
const GRADING_ATTRIBUTES = [
  'response-identifier',
  'max-choices',
  'min-choices',
  'max-associations',
  'min-associations',
  'identifier',
  'match-max',
];
const CHOICES = ['qti-simple-choice', 'qti-simple-match-set', 'qti-simple-associable-choice'];

/** An interaction, a list of its choices or one of them, by what grades it. */
const bareOf = (e: XmlElement): XmlElement => ({
  name: e.name,
  attributes: Object.fromEntries(
    Object.entries(e.attributes).filter(([name]) => GRADING_ATTRIBUTES.includes(name)),
  ),
  children: e.children
    .filter(isElement)
    .filter((c) => CHOICES.includes(c.name))
    .map(bareOf),
});

/**
 * The item reduced to what grades it, for the engine: its declarations, its interaction
 * with its choices' names, its rules. What is shown is read apart: a feedback or a style
 * the engine would refuse is no reason to lose a question. Without its rules when these
 * are what it cannot read (another tool's own template): the key then says what is right.
 */
function gradable(root: XmlElement, interaction: XmlElement): string | null {
  const own = root.children.filter(isElement);
  const named = (name: string) => own.filter((e) => e.name === name);
  const bare = bareOf(interaction);
  const item = (rules: XmlElement[]) =>
    writeXml({
      name: 'qti-assessment-item',
      attributes: {
        xmlns: 'http://www.imsglobal.org/xsd/imsqtiasi_v3p0',
        identifier: 'import',
        title: 'import',
        adaptive: 'false',
        'time-dependent': 'false',
      },
      children: [
        ...named('qti-response-declaration'),
        ...named('qti-outcome-declaration'),
        {
          name: 'qti-item-body',
          attributes: {},
          // A text entry stands in a paragraph.
          children: [{ name: 'div', attributes: {}, children: [bare] }],
        },
        ...rules,
      ],
    });
  return (
    [item(named('qti-response-processing')), item([])].find((xml) => qtiRuntime.validate(xml).ok) ??
    null
  );
}

/** A gap to fill shows as one, unless nothing follows it: the answer then simply comes next. */
function gapIn(body: XmlElement, gap: XmlElement): XmlNode[] {
  const holds = (e: XmlElement): boolean =>
    e === gap || e.children.some((c) => isElement(c) && holds(c));
  const holder = descendants(body)
    .filter((e) => e !== gap && holds(e))
    .at(-1);
  const around = (holder ?? body).children;
  const after = around.slice(around.findIndex((c) => isElement(c) && holds(c)) + 1);
  return after.some((c) => /[\p{L}\p{N}]/u.test(plainText(c))) ? ['…'] : [];
}

/** The one feedback an item gives as a whole is its explanation; several depend on the answer. */
function explanationOf(root: XmlElement): string | null {
  const feedback = root.children.filter(isElement).filter((e) => e.name === 'qti-modal-feedback');
  if (feedback.length !== 1) return null;
  try {
    const content = new ItemContent();
    const text = content.blocks(feedback[0].children);
    return content.pictures.length === 0 && text ? text : null;
  } catch (err) {
    // Shown after the answer: the question is whole without it.
    if (err instanceof ContentError) return null;
    throw err;
  }
}

// ─── By interaction ──────────────────────────────────────────────────────────

interface Item {
  xml: string;
  root: XmlElement;
  interaction: XmlElement;
  /** Its response's identifier and declaration. */
  response: string;
  declared: XmlElement;
  /** It says it is graded, whether or not the engine reads how. */
  graded: boolean;
  id: string;
}
type Read = Pick<ImportedItem, 'question' | 'changes'>;

/** Each interaction's reading; a `gap` stands in its text, the others hold their prompt. */
const READERS: Record<string, { read: (item: Item) => Read; gap?: boolean }> = {
  choice: { read: readChoice },
  order: { read: readOrder },
  match: { read: readMatch },
  textEntry: { read: readTextEntry, gap: true },
};

const empty = (type: QuestionTypeName): ImportedItem['question'] => ({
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

const correctOf = (item: Item): string[] =>
  descendants(item.declared)
    .filter((e) => e.name === 'qti-correct-response')
    .flatMap((e) => e.children.filter(isElement))
    .map((v) => plainText(v).trim());

/** The answers' scores on the item, as shares of the best one; null when it tells none apart. */
function creditsOf(item: Item, answers: readonly QtiResponseValue[]): (number | null)[] | null {
  const scores = answers.map((answer) => {
    const graded = qtiRuntime.score(item.xml, { [item.response]: answer });
    // An answer the item does not take (one pick too many) tells nothing of its grading.
    return graded.accepted ? graded.score : null;
  });
  const best = Math.max(0, ...scores.map((s) => s ?? 0));
  return best > 0 ? scores.map((s) => (s === null ? null : Math.max(0, s) / best)) : null;
}

/** How far a question's grading is from the item's, on the same answers. */
function distance(
  question: ItemQuestion,
  answers: readonly QtiResponseValue[],
  credits: readonly (number | null)[],
): number {
  const xml = writePreset(question);
  if (!xml) return Number.POSITIVE_INFINITY;
  return answers.reduce<number>((sum, answer, i) => {
    const credit = credits[i];
    if (credit === null) return sum;
    return sum + Math.abs(qtiRuntime.score(xml, { [RESPONSE]: answer }).credit - credit);
  }, 0);
}
const SAME = 1e-6;

/** The nearest of a question's gradings to the item's, and whether it is the same. */
function nearest(
  candidates: readonly ImportedItem['question'][],
  answers: readonly { theirs: QtiResponseValue; ours: QtiResponseValue }[],
  credits: readonly (number | null)[],
): { question: ImportedItem['question']; same: boolean } {
  const ours = answers.map((a) => a.ours);
  const [best] = candidates
    .map((question) => ({ question, off: distance(question, ours, credits) }))
    .sort((a, b) => a.off - b.off);
  return { question: best.question, same: best.off < SAME };
}

/** The choices as options, shuffled once when the item asked for it: they are then shown as they are. */
function choicesOf(item: Item): Pick<ItemOption, 'id' | 'text' | 'picture' | 'fields'>[] {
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

const both = (ids: readonly string[], several: boolean) => ({
  theirs: several ? [...ids] : ids[0],
  ours: several ? ids.map(choiceId) : choiceId(ids[0]),
});

function readChoice(item: Item): Read {
  const choices = choicesOf(item);
  const several = item.declared.attributes.cardinality === 'multiple';
  const pictures = choices.filter((c) => c.picture).length;
  // Pictures are answers when each choice is one, alone: QuizDock shows no other.
  if (
    pictures > 0 &&
    (pictures < choices.length ||
      choices.some((c) => c.text) ||
      !(IMAGE_CHOICE_OPTION_COUNTS as readonly number[]).includes(choices.length))
  ) {
    throw new Left('choice_pictures');
  }
  const ids = choices.map((c) => c.id);
  const key = correctOf(item).filter((id) => ids.includes(id));
  const answers = picksOf(ids, key, several);
  const credits = creditsOf(
    item,
    answers.map((a) => a.theirs),
  );
  // Without a key nor a grading, it asks an opinion.
  if (!credits && key.length === 0) {
    if (item.graded || several || pictures > 0) throw new Left('no_answer');
    return {
      question: {
        ...empty('poll'),
        options: choices.map((c) => ({ ...c, isCorrect: false, correctOrderIndex: null })),
      },
      changes: [],
    };
  }
  const best = credits ? answers[credits.indexOf(Math.max(...credits.map((c) => c ?? 0)))] : null;
  // The key the item gives, unless its own grading prefers another answer.
  const keyed = answers.findIndex((a) => sameSet([a.theirs].flat() as string[], key));
  const right = credits && best && credits[keyed] !== 1 ? ([best.theirs].flat() as string[]) : key;
  const question: ImportedItem['question'] = {
    ...empty(pictures > 0 ? 'image_choice' : several ? 'multiple_choice' : 'single_choice'),
    multiSelect: pictures > 0 && several,
    options: choices.map((c) => ({
      ...c,
      isCorrect: right.includes(c.id),
      correctOrderIndex: null,
    })),
  };
  if (!credits) return { question, changes: [{ code: 'grading' }] };
  const candidates = several
    ? [question, { ...question, scoring: 'partial' as const }]
    : [question];
  const found = nearest(candidates, answers, credits);
  return { question: found.question, changes: found.same ? [] : [{ code: 'weights' }] };
}

const sameSet = (a: readonly string[], b: readonly string[]) =>
  a.length === b.length && a.every((v) => b.includes(v));

/** The answers a choice is tried on: every one where they are few, those that tell gradings apart else. */
function picksOf(ids: readonly string[], key: readonly string[], several: boolean) {
  if (!several) return ids.map((id) => both([id], false));
  const sets =
    ids.length <= 5
      ? Array.from({ length: 2 ** ids.length - 1 }, (_, i) =>
          ids.filter((_, bit) => (i + 1) & (1 << bit)),
        )
      : [
          [...key],
          [...ids],
          ...ids.map((id) => [id]),
          ...ids.map((id) => (key.includes(id) ? key.filter((k) => k !== id) : [...key, id])),
        ];
  return sets.filter((set) => set.length > 0).map((set) => both(set, true));
}

function readOrder(item: Item): Read {
  const choices = choicesOf(item);
  if (choices.some((c) => c.picture)) throw new Left('choice_pictures');
  const key = correctOf(item);
  if (key.length === 0) throw new Left('no_answer');
  // Placing only some of them is another question.
  if (key.length !== choices.length) throw new Left('partial_order');
  const swapped = (i: number, j: number) =>
    key.map((id, at) => (at === i ? key[j] : at === j ? key[i] : id));
  const answers = [
    key,
    [...key].reverse(),
    [...key.slice(1), key[0]],
    ...key.slice(1).map((_, i) => swapped(i, i + 1)),
  ].map((ids) => both(ids, true));
  const credits = creditsOf(
    item,
    answers.map((a) => a.theirs),
  );
  // Shown in the right order, it would answer itself.
  const shown = choices.every((c, i) => c.id === key[i])
    ? [...choices.slice(1), choices[0]]
    : choices;
  const question: ImportedItem['question'] = {
    ...empty('ordering'),
    options: shown.map((c) => ({ ...c, isCorrect: false, correctOrderIndex: key.indexOf(c.id) })),
  };
  if (!credits) return { question, changes: [{ code: 'grading' }] };
  const found = nearest([question, { ...question, scoring: 'partial' }], answers, credits);
  return { question: found.question, changes: found.same ? [] : [{ code: 'order_share' }] };
}

/** Two lists whose items go one to one; several to one, or some to none, is another question. */
function readMatch(item: Item): Read {
  const [lefts = [], rights = []] = descendants(item.interaction)
    .filter((e) => e.name === 'qti-simple-match-set')
    .map((set) => set.children.filter(isElement).map(associable));
  const pairs = correctOf(item).map((pair) => pair.split(/\s+/));
  if (pairs.length === 0) throw new Left('no_answer');
  const count = lefts.length;
  const each = (side: number, ids: string[]) =>
    pairs.length === ids.length && ids.every((id) => pairs.some((pair) => pair[side] === id));
  if (
    count < OPTIONS_MIN ||
    count > capabilitiesOf('matching').maxOptions! ||
    !each(0, idsOf(lefts)) ||
    !each(1, idsOf(rights))
  ) {
    throw new Left('pairs');
  }
  const places = idsOf(lefts).map((id) =>
    rights.findIndex((r) => r.id === pairs.find(([left]) => left === id)![1]),
  );
  const question: ImportedItem['question'] = {
    ...empty('matching'),
    options: lefts.map((left, i) => ({
      ...left,
      picture: null,
      isCorrect: false,
      correctOrderIndex: null,
      fields: { match: rights[places[i]].text },
      place: places[i],
    })),
  };
  // Each pair alone, all but one, two of them crossed, and all of them.
  const key = lefts.map((_, i) => [i, places[i]]);
  const crossed = (i: number) =>
    key.map(([left, place], at) =>
      at === i ? [left, places[i - 1]] : at === i - 1 ? [left, places[i]] : [left, place],
    );
  const answers = [
    key,
    ...key.map((pair) => [pair]),
    ...key.map((pair) => key.filter((other) => other !== pair)),
    ...key.slice(1).map((_, i) => crossed(i + 1)),
  ].map((given) => ({
    theirs: given.map(([left, place]) => `${lefts[left].id} ${rights[place].id}`),
    ours: given.map(([left, place]) => `${choiceId(lefts[left].id)} ${matchId(place)}`),
  }));
  const credits = creditsOf(
    item,
    answers.map((a) => a.theirs),
  );
  if (!credits) return { question, changes: [{ code: 'grading' }] };
  const found = nearest([question, { ...question, scoring: 'partial' }], answers, credits);
  return { question: found.question, changes: found.same ? [] : [{ code: 'pair_share' }] };
}

const idsOf = (choices: readonly { id: string }[]) => choices.map((c) => c.id);

/** An item of one of a match's lists. */
function associable(e: XmlElement): { id: string; text: string } {
  const content = new ItemContent();
  const text = content.line(e.children);
  if (content.pictures.length > 0) throw new Left('choice_pictures');
  return { id: e.attributes.identifier ?? '', text };
}

function readTextEntry(item: Item): Read {
  const { 'base-type': base, cardinality } = item.declared.attributes;
  if (cardinality !== 'single') throw new Left('interaction', 'textEntry');
  if (base === 'float' || base === 'integer') return readNumber(item);
  if (base === 'string') return readText(item);
  throw new Left('interaction', 'textEntry');
}

function readText(item: Item): Read {
  // The texts it may accept: its key, its mapping's, those its rules name.
  const named = descendants(item.root).flatMap((e) =>
    e.name === 'qti-map-entry'
      ? [e.attributes['map-key'] ?? '']
      : e.name === 'qti-base-value' && e.attributes['base-type'] === 'string'
        ? [plainText(e)]
        : [],
  );
  const texts = [...new Set([...correctOf(item), ...named])].filter((t) => normalizeAnswer(t));
  if (texts.length === 0) throw new Left('no_answer');
  const credits = creditsOf(item, texts);
  const earns = (i: number) =>
    credits ? (credits[i] ?? 0) : correctOf(item).includes(texts[i]) ? 1 : 0;
  // One entry for what QuizDock compares alike: it ignores the case and the accents.
  const accepted = texts.filter(
    (t, i) =>
      earns(i) > 0 &&
      texts.findIndex((u, j) => earns(j) > 0 && normalizeAnswer(u) === normalizeAnswer(t)) === i,
  );
  if (accepted.length === 0) throw new Left('no_answer');
  if (accepted.length > ACCEPTED_ANSWERS_MAX) throw new Left('choices');
  const changes: QtiChange[] = credits
    ? texts.flatMap((answer, i) =>
        earns(i) > 0 && earns(i) < 1 - SAME
          ? [{ code: 'answer_worth' as const, answer, percent: Math.round(earns(i) * 100) }]
          : [],
      )
    : [{ code: 'grading' }];
  return { question: { ...empty('text_input'), acceptedAnswers: accepted }, changes };
}

function readNumber(item: Item): Read {
  const target = Number(correctOf(item)[0] ?? Number.NaN);
  if (!Number.isFinite(target)) throw new Left('no_answer');
  const equal = descendants(item.root).find((e) => e.name === 'qti-equal')?.attributes;
  // One figure for both sides, or one each: QuizDock takes the same on both, the wider.
  const sides = (equal?.tolerance ?? '')
    .split(/\s+/)
    .map(Number)
    .filter((n) => Number.isFinite(n) && n >= 0);
  const wide = Math.max(0, ...sides);
  const tolerance =
    equal?.['tolerance-mode'] === 'relative' ? (Math.abs(target) * wide) / 100 : wide;
  const question = {
    ...empty('numeric'),
    numericValue: target,
    numericTolerance: Number(tolerance.toPrecision(12)),
  };
  const whole = item.declared.attributes['base-type'] === 'integer';
  const step = tolerance || Math.max(1, Math.abs(target) / 10);
  const answers = [0, 0.5, 0.99, 1.01, 2]
    .flatMap((n) => [target - n * step, target + n * step])
    .map((n) => (whole ? Math.round(n) : Number(n.toPrecision(12))));
  const credits = creditsOf(item, answers);
  if (!credits) return { question, changes: [{ code: 'grading' }] };
  const same = distance(question, answers, credits) < SAME;
  if (same) return { question, changes: [] };
  // A margin of another shape (one side wider, a share of the answer), or another rule altogether.
  return { question, changes: [{ code: wide > 0 ? 'tolerance' : 'grading' }] };
}
