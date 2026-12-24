import { XMLParser, XMLValidator } from 'fast-xml-parser';

/**
 * A document from elsewhere as a tree, its texts and elements in their order: what a
 * mixed content needs (`Look at <b>this</b>:`), which the engine's reading sets apart.
 */
export interface XmlElement {
  /** Its local name: a prefix (`qti:`, `m:`) says nothing here. */
  name: string;
  attributes: Record<string, string>;
  children: XmlNode[];
}
export type XmlNode = string | XmlElement;

type Raw = Record<string, unknown>;
const ATTRIBUTES = ':@';
const TEXT = '#text';

const parser = new XMLParser({
  preserveOrder: true,
  ignoreAttributes: false,
  attributeNamePrefix: '',
  parseTagValue: false,
  parseAttributeValue: false,
  trimValues: false,
  // `&nbsp;` and its like, which authoring tools write; never one the document declares.
  htmlEntities: true,
  ignoreDeclaration: true,
  ignorePiTags: true,
  cdataPropName: '#cdata',
});

const localName = (name: string) => name.slice(name.indexOf(':') + 1);

function nodeOf(raw: Raw): XmlNode[] {
  if (TEXT in raw) return [String(raw[TEXT])];
  if ('#cdata' in raw) return (raw['#cdata'] as Raw[]).flatMap(nodeOf);
  const name = Object.keys(raw).find((key) => key !== ATTRIBUTES);
  if (!name) return [];
  return [
    {
      name: localName(name),
      attributes: (raw[ATTRIBUTES] as Record<string, string> | undefined) ?? {},
      children: (raw[name] as Raw[]).flatMap(nodeOf),
    },
  ];
}

/**
 * A document's root, or null when it is not XML or declares a DTD: an entity it would
 * define could reach a file or grow without end.
 */
export function readXml(source: string): XmlElement | null {
  const xml = source.replace(/^\uFEFF/, '').trimStart();
  if (/<!DOCTYPE|<!ENTITY/i.test(xml) || XMLValidator.validate(xml) !== true) return null;
  const root = (parser.parse(xml) as Raw[]).flatMap(nodeOf).find((n) => typeof n !== 'string');
  return root ?? null;
}

export const isElement = (node: XmlNode): node is XmlElement => typeof node !== 'string';

/** Every element under one, at any depth, in the document's order. */
export const descendants = (e: XmlElement): XmlElement[] =>
  e.children.filter(isElement).flatMap((c) => [c, ...descendants(c)]);

export const childNamed = (e: XmlElement | undefined, name: string): XmlElement | undefined =>
  e?.children.filter(isElement).find((c) => c.name === name);

/** All the text under an element, its spaces collapsed. */
export const plainText = (e: XmlNode | undefined): string =>
  e === undefined ? '' : typeof e === 'string' ? e : e.children.map(plainText).join('');

const escapedText = (text: string) =>
  text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/\r/g, '&#13;');
/** An attribute's line breaks and tabs would be read back as spaces. */
const escapedAttribute = (text: string) =>
  escapedText(text).replace(/"/g, '&quot;').replace(/\n/g, '&#10;').replace(/\t/g, '&#9;');

/** An element written back as XML. */
export function writeXml(node: XmlNode): string {
  if (!isElement(node)) return escapedText(node);
  const attributes = Object.entries(node.attributes)
    .map(([name, value]) => ` ${name}="${escapedAttribute(value)}"`)
    .join('');
  return node.children.length > 0
    ? `<${node.name}${attributes}>${node.children.map(writeXml).join('')}</${node.name}>`
    : `<${node.name}${attributes}/>`;
}

/** An element, briefly said. */
export const element = (
  name: string,
  attributes: Record<string, string> = {},
  children: XmlNode[] = [],
): XmlElement => ({ name, attributes, children });
