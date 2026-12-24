import MarkdownIt from 'markdown-it';
import { readXml, type XmlElement, type XmlNode } from './xml-tree';

/**
 * A text of QuizDock's (Markdown, `components/markdown.tsx` in the frontend) as the XHTML an
 * item holds: the same few marks, everything else as its words alone.
 */

const markdown = new MarkdownIt('commonmark', { html: false, xhtmlOut: true });
/** What QuizDock shows, by profile; the rest is unwrapped, its text kept. */
const BLOCK = new Set(['p', 'strong', 'em', 'ul', 'ol', 'li', 'code', 'pre', 'br', 'img']);
const INLINE = new Set(['strong', 'em', 'code']);

/** Where a picture of the text is in the package; null leaves it out. */
export type PictureSrc = (src: string) => string | null;

function kept(nodes: readonly XmlNode[], allowed: ReadonlySet<string>, at: PictureSrc): XmlNode[] {
  return nodes.flatMap((node): XmlNode[] => {
    if (typeof node === 'string') return [node];
    const children = kept(node.children, allowed, at);
    if (!allowed.has(node.name)) return children;
    if (node.name !== 'img') return [{ name: node.name, attributes: {}, children }];
    const src = at(node.attributes.src ?? '');
    return src === null
      ? []
      : [{ name: 'img', attributes: { src, alt: node.attributes.alt ?? '' }, children: [] }];
  });
}

const parsed = (html: string): XmlNode[] =>
  // An entity is written by its character: XML knows five of them.
  readXml(`<div>${html}</div>`)?.children ?? [];

/** A text's blocks: its paragraphs, its lists. */
export function blocksOf(text: string, at: PictureSrc = () => null): XmlElement[] {
  const nodes = kept(parsed(markdown.render(text)), BLOCK, at);
  // What stands between two blocks is only their layout.
  return nodes.flatMap((n) =>
    typeof n !== 'string'
      ? [n]
      : n.trim()
        ? [{ name: 'p', attributes: {}, children: [n.trim()] }]
        : [],
  );
}

/** A text on one line: a choice's. */
export const inlineOf = (text: string): XmlNode[] =>
  kept(parsed(markdown.renderInline(text)), INLINE, () => null);
