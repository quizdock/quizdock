import { capabilitiesOf } from '@quiz-dock/contracts';
import { blocksOf, inlineOf, type PictureSrc } from './markdown-html';
import { cleanText, type ItemQuestion, writePreset } from './preset-item';
import {
  childNamed,
  descendants,
  element,
  isElement,
  plainText,
  readXml,
  writeXml,
  type XmlElement,
} from './xml-tree';

/**
 * A question as an item for another tool (SPECIFICATIONS-ANSWER-MODEL §8 quater, 4d): QTI 3
 * alone, none of QuizDock's operators, its texts as HTML. The stored item keeps both, which
 * another engine would not read: every typed answer would earn nothing.
 */

/** What another tool grades more strictly than QuizDock. */
export const QTI_STRICTER = ['closest', 'typos'] as const;
export type QtiStricter = (typeof QTI_STRICTER)[number];

/** Where a question's scoring has no equal in QTI alone. */
export const stricterIn = (scoring: string): QtiStricter[] =>
  // The nearest answers of a room are ranked by QuizDock; a typo takes an operator of its own.
  scoring === 'closest' ? ['closest'] : scoring === 'lenient' ? ['typos'] : [];

/** A question's own media, by its path from the item. */
export interface ItemMedia {
  picture?: { src: string; alt: string };
  sound?: { src: string; type: string };
  video?: { src: string; type: string };
}

export interface ItemToExport {
  /** The question as its item says it, its pictures by their path from the item. */
  question: ItemQuestion;
  explanation: string | null;
  media: ItemMedia;
  /** BCP 47: its quiz's. */
  language: string;
  /** Where the pictures its texts hold are. */
  pictureSrc: PictureSrc;
}

const TEMPLATES = 'https://purl.imsglobal.org/spec/qti/v3p0/rptemplates';
const FEEDBACK = 'FEEDBACK';
const EXPLANATION = 'explanation';
const TITLE_MAX = 100;

/** A question's item, whole and valid; null for a step that takes no answer. */
export function exportItem(from: ItemToExport): string | null {
  // Typos tolerated are QuizDock's; the rest of its gradings are QTI's own.
  const scoring = from.question.scoring === 'lenient' ? 'standard' : from.question.scoring;
  const xml = writePreset({ ...from.question, scoring });
  const root = xml === null ? null : readXml(xml);
  if (!root) return null;
  const { question, explanation, language } = from;
  const caps = capabilitiesOf(question.type, { multiSelect: question.multiSelect });

  root.attributes['xml:lang'] = language;
  const body = childNamed(root, 'qti-item-body')!;
  body.children = bodyOf(body, from);
  const title = blocksOf(question.prompt, from.pictureSrc)
    .map(plainText)
    .join(' ')
    .replace(/\s+/g, ' ')
    .trim();
  root.attributes.title = title ? [...title].slice(0, TITLE_MAX).join('') : question.id;

  if (caps.fields.has('acceptedAnswers')) acceptTexts(root, question.acceptedAnswers);
  if (caps.graded) {
    childNamed(root, 'qti-outcome-declaration')!.attributes['normal-maximum'] = String(
      bestScore(question),
    );
  }
  if (explanation) addExplanation(root, explanation, from.pictureSrc);
  return `<?xml version="1.0" encoding="UTF-8"?>\n${writeXml(root)}\n`;
}

/** The score its best answer earns: one, or one for each part of an answer counted by parts. */
function bestScore(q: ItemQuestion): number {
  if (q.scoring !== 'partial') return 1;
  return q.options.filter((o) => o.isCorrect || o.correctOrderIndex !== null || o.match).length;
}

const CHOICE = /^qti-simple-(associable-)?choice$/;

/** The question's text and media, then its interaction. */
function bodyOf(body: XmlElement, { question, media, pictureSrc }: ItemToExport): XmlElement[] {
  const interaction = descendants(body).find((e) => e.name.endsWith('-interaction'))!;
  const offered = interaction.children.filter(isElement).filter((e) => e.name !== 'qti-prompt');
  // A match offers its second side after its first, in the order its places say.
  const texts = [
    ...question.options.map((o) => o.text),
    ...question.options
      .flatMap((o) => o.match ?? [])
      .sort((a, b) => a.place - b.place)
      .map((m) => m.text),
  ];
  const choices = descendants(interaction).filter((e) => CHOICE.test(e.name));
  choices.forEach((choice, i) => {
    // Its picture is in its place already; its words are HTML like the rest.
    const pictures = choice.children.filter(isElement);
    choice.children = [...inlineOf(texts[i]), ...pictures];
  });
  const text = blocksOf(question.prompt, pictureSrc);
  const shown = [
    ...(media.picture ? [element('p', {}, [element('img', { ...media.picture })])] : []),
    ...(media.sound ? [recording('audio', media.sound)] : []),
    ...(media.video ? [recording('video', media.video)] : []),
  ];
  // A typed answer stands in a paragraph, after the question.
  if (offered.length === 0) return [...text, ...shown, element('p', {}, [interaction])];
  // One paragraph is the interaction's own prompt, which holds no block.
  const [only] = text;
  const asPrompt = text.length === 1 && only.name === 'p';
  interaction.children = [
    ...(asPrompt ? [element('qti-prompt', {}, only.children)] : []),
    ...offered,
  ];
  return [...(asPrompt ? [] : text), ...shown, interaction];
}

/** `controls` is a boolean of XML's there, not HTML's bare attribute. */
const recording = (name: 'audio' | 'video', { src, type }: { src: string; type: string }) =>
  element('div', {}, [element(name, { controls: 'true' }, [element('source', { src, type })])]);

/** A letter without its accent, as QuizDock compares them. */
const unaccented = (text: string) =>
  text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .normalize('NFC');

/**
 * The accepted texts as QTI's own mapping, the case ignored. An accent counts for it: a
 * text that has some is accepted without them too.
 */
function acceptTexts(root: XmlElement, accepted: readonly string[]): void {
  const texts = accepted.map((t) => cleanText(t).trim()).filter(Boolean);
  const keys = [...new Set(texts.flatMap((t) => [t, unaccented(t)]))].filter(
    (key, i, all) => all.findIndex((k) => k.toLowerCase() === key.toLowerCase()) === i,
  );
  childNamed(root, 'qti-response-declaration')!.children = [
    element('qti-correct-response', {}, [element('qti-value', {}, [texts[0] ?? ''])]),
    element(
      'qti-mapping',
      { 'default-value': '0' },
      keys.map((key) =>
        element('qti-map-entry', {
          'map-key': key,
          'mapped-value': '1',
          'case-sensitive': 'false',
        }),
      ),
    ),
  ];
  const processing = childNamed(root, 'qti-response-processing')!;
  processing.attributes = { template: `${TEMPLATES}/map_response.xml` };
  processing.children = [];
}

/** The explanation, shown once the question is answered, whatever was. */
function addExplanation(root: XmlElement, explanation: string, at: PictureSrc): void {
  const blocks = blocksOf(explanation, at);
  if (blocks.length === 0) return;
  const outcomes = root.children.findIndex(
    (c) => isElement(c) && c.name === 'qti-outcome-declaration',
  );
  root.children.splice(
    outcomes + 1,
    0,
    element(
      'qti-outcome-declaration',
      { identifier: FEEDBACK, cardinality: 'single', 'base-type': 'identifier' },
      [element('qti-default-value', {}, [element('qti-value', {}, [EXPLANATION])])],
    ),
  );
  root.children.push(
    element(
      'qti-modal-feedback',
      { 'outcome-identifier': FEEDBACK, identifier: EXPLANATION, 'show-hide': 'show' },
      [element('qti-content-body', {}, blocks)],
    ),
  );
}
