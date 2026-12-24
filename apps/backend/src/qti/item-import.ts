import { serverInteraction } from '../interactions';
import { ContentError, ItemContent } from './item-markdown';
import { type ForeignItem, type ImportedItem, type ItemImport, Left } from './item-reader';
import { writePreset } from './preset-item';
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
  const reader = serverInteraction(kindOf(interaction))?.import;
  if (!reader) throw new Left('interaction', kindOf(interaction));
  if (root.attributes.adaptive === 'true') throw new Left('steps');
  const names = new Set(descendants(root).map((e) => e.name));
  if (names.has('qti-template-declaration')) throw new Left('random');
  if (names.has('qti-assessment-stimulus-ref')) throw new Left('shared_text');
  const readable = gradable(root, interaction, reader.attributes);
  if (readable === null) throw new Left('unreadable');

  const declared = root.children
    .filter(isElement)
    .find(
      (e) =>
        e.name === 'qti-response-declaration' &&
        e.attributes.identifier === interaction.attributes['response-identifier'],
    );
  if (!declared) throw new Left('unreadable');
  const item: ForeignItem = {
    xml: readable,
    root,
    interaction,
    response: declared.attributes.identifier,
    declared,
    graded: names.has('qti-response-processing'),
    id: root.attributes.identifier ?? '',
    write: writePreset,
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
const bareOf = (e: XmlElement, also: readonly string[] = []): XmlElement => ({
  name: e.name,
  attributes: Object.fromEntries(
    Object.entries(e.attributes).filter(
      ([name]) => GRADING_ATTRIBUTES.includes(name) || also.includes(name),
    ),
  ),
  children: e.children
    .filter(isElement)
    .filter((c) => CHOICES.includes(c.name))
    .map((c) => bareOf(c)),
});

/**
 * The item reduced to what grades it, for the engine: its declarations, its interaction
 * with its choices' names, its rules. What is shown is read apart: a feedback or a style
 * the engine would refuse is no reason to lose a question. Without its rules when these
 * are what it cannot read (another tool's own template): the key then says what is right.
 */
function gradable(
  root: XmlElement,
  interaction: XmlElement,
  attributes?: readonly string[],
): string | null {
  const own = root.children.filter(isElement);
  const named = (name: string) => own.filter((e) => e.name === name);
  const bare = bareOf(interaction, attributes);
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
