import type { XmlElement, XmlNode } from './xml-tree';
import { isElement, plainText } from './xml-tree';

/**
 * An item's content as the Markdown QuizDock shows (paragraphs, bold, italics, lists,
 * code), its media set apart. What QuizDock cannot show stops the reading with its
 * reason: a question is not asked with a part missing.
 */

/** Why a content cannot be shown. */
export type ContentIssue = 'formula' | 'table' | 'random' | 'sound_or_video' | 'picture';

export class ContentError extends Error {
  constructor(readonly issue: ContentIssue) {
    super(issue);
  }
}

export interface ItemPicture {
  src: string;
  alt: string;
}

/** What an interaction leaves in the text around it: its prompt, a gap, nothing. */
type InteractionText = (e: XmlElement) => XmlNode[];

/** A line break, until its paragraph is written: spaces are collapsed around it. */
const BREAK = '\u0001';

/** Shown after an answer, or to the examiner: no part of what is asked. */
const LEFT_OUT = new Set([
  'qti-feedback-inline',
  'qti-feedback-block',
  'qti-stylesheet',
  'qti-catalog-info',
  'style',
  'script',
]);
const BLOCKS = new Set(
  'p div section article header footer blockquote address figure figcaption h1 h2 h3 h4 h5 h6 dl dt dd li qti-rubric-block qti-content-body qti-prompt'.split(
    ' ',
  ),
);
const BOLD = new Set(['strong', 'b']);
const ITALIC = new Set(['em', 'i', 'cite', 'dfn', 'var']);
const CODE = new Set(['code', 'kbd', 'samp', 'tt']);

const RAISED: Record<string, string> = Object.fromEntries(
  [...'0123456789+-−=()n'].map((c, i) => [c, [...'⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻⁻⁼⁽⁾ⁿ'][i]]),
);
const LOWERED: Record<string, string> = Object.fromEntries(
  [...'0123456789+-−=()'].map((c, i) => [c, [...'₀₁₂₃₄₅₆₇₈₉₊₋₋₌₍₎'][i]]),
);
/** `H<sub>2</sub>O` keeps its meaning as H₂O; an index with no such character is a formula. */
function shifted(e: XmlElement, characters: Record<string, string>): string {
  return [...plainText(e).trim()]
    .map((c) => {
      const to = characters[c];
      if (to === undefined) throw new ContentError('formula');
      return to;
    })
    .join('');
}

/** A text as Markdown reads it back: only what would make a mark of it is escaped. */
function escapeMarks(text: string): string {
  let out = text.replace(/<(?=[A-Za-z/!])/g, '\\<').replace(/\](?=[([])/g, '\\]');
  for (const mark of ['*', '_', '`']) {
    if (out.split(mark).length > 2) out = out.replaceAll(mark, `\\${mark}`);
  }
  return out;
}
/** A paragraph's first characters that would start a list, a heading, a quote. */
const escapeStart = (line: string) =>
  line.replace(/^([#>+-]+|\d+[.)])(?=\s)/, (start) =>
    /^\d/.test(start) ? `${start.slice(0, -1)}\\${start.slice(-1)}` : `\\${start}`,
  );

/** Marks around a text, its outer spaces left outside of them. */
function marked(text: string, mark: string): string {
  const inner = text.trim();
  if (!inner) return text;
  const at = text.indexOf(inner);
  return `${text.slice(0, at)}${mark}${inner}${mark}${text.slice(at + inner.length)}`;
}

export class ItemContent {
  readonly pictures: ItemPicture[] = [];

  constructor(private readonly interaction: InteractionText = () => []) {}

  /** A content as paragraphs, one blank line between them. */
  blocks(nodes: readonly XmlNode[]): string {
    const out: string[] = [];
    let line = '';
    const flush = () => {
      const text = line
        .replace(/\s+/g, ' ')
        .split(BREAK)
        .map((part) => part.trim())
        .join('  \n')
        .trim();
      if (text) out.push(escapeStart(text));
      line = '';
    };
    for (const node of nodes) {
      if (!isElement(node)) {
        line += escapeMarks(node.replace(/\s+/g, ' '));
      } else if (this.isBlock(node)) {
        flush();
        const text = this.block(node);
        if (text) out.push(text);
      } else {
        line += this.inline(node);
      }
    }
    flush();
    return out.join('\n\n');
  }

  /** A content on one line: a choice's, whose paragraphs are only its layout. */
  line(nodes: readonly XmlNode[]): string {
    return this.blocks(nodes)
      .replace(/\s*\n+\s*/g, ' ')
      .trim();
  }

  private isBlock(e: XmlElement): boolean {
    return (
      BLOCKS.has(e.name) ||
      ['ul', 'ol', 'pre'].includes(e.name) ||
      // An unknown wrapper is one when it holds one.
      (e.children.some((c) => isElement(c) && this.isBlock(c)) && !this.isInteraction(e))
    );
  }

  private isInteraction(e: XmlElement): boolean {
    return e.name.endsWith('-interaction');
  }

  private block(e: XmlElement): string {
    if (LEFT_OUT.has(e.name)) return '';
    if (e.name === 'qti-rubric-block') {
      const views = (e.attributes.view ?? 'candidate').split(/\s+/);
      return views.includes('candidate') ? this.blocks(e.children) : '';
    }
    if (e.name === 'ul' || e.name === 'ol') return this.list(e, 0);
    if (e.name === 'pre') return `\`\`\`\n${plainText(e).replace(/^\n|\n$/g, '')}\n\`\`\``;
    const text = this.blocks(e.children);
    return /^h[1-6]$/.test(e.name) && text && !text.includes('\n') ? marked(text, '**') : text;
  }

  private list(e: XmlElement, depth: number): string {
    let n = 0;
    return e.children
      .filter(isElement)
      .map((item) => {
        n += 1;
        const nested = item.children.filter((c) => isElement(c) && /^[uo]l$/.test(c.name));
        const own = this.line(item.children.filter((c) => !nested.includes(c)));
        const mark = e.name === 'ol' ? `${n}.` : '-';
        return [
          `${'   '.repeat(depth)}${mark} ${own}`,
          ...nested.map((l) => this.list(l as XmlElement, depth + 1)),
        ].join('\n');
      })
      .join('\n');
  }

  private inline(e: XmlElement): string {
    if (LEFT_OUT.has(e.name)) return '';
    if (this.isInteraction(e)) return this.blocks(this.interaction(e));
    const inner = () =>
      e.children.map((c) => (isElement(c) ? this.inline(c) : this.text(c))).join('');
    if (BOLD.has(e.name)) return marked(inner(), '**');
    if (ITALIC.has(e.name)) return marked(inner(), '*');
    if (CODE.has(e.name)) return marked(plainText(e), '`');
    switch (e.name) {
      case 'br':
        return BREAK;
      case 'sup':
        return shifted(e, RAISED);
      case 'sub':
        return shifted(e, LOWERED);
      case 'math':
        throw new ContentError('formula');
      case 'table':
        throw new ContentError('table');
      case 'qti-printed-variable':
        throw new ContentError('random');
      case 'audio':
      case 'video':
        throw new ContentError('sound_or_video');
      case 'svg':
        throw new ContentError('picture');
      case 'img':
        this.pictures.push({ src: e.attributes.src ?? '', alt: e.attributes.alt ?? '' });
        return '';
      case 'object':
        return this.object(e);
      default:
        return inner();
    }
  }

  private text(text: string): string {
    return escapeMarks(text.replace(/\s+/g, ' '));
  }

  /** What an `object` holds, by its type: its content is the words for who cannot see it. */
  private object(e: XmlElement): string {
    const type = e.attributes.type ?? '';
    const src = e.attributes.data ?? '';
    if (/^(audio|video)\//.test(type)) throw new ContentError('sound_or_video');
    if (!/^image\//.test(type) && !/\.(png|jpe?g|gif|webp|avif)$/i.test(src)) {
      throw new ContentError('picture');
    }
    this.pictures.push({ src, alt: plainText(e).replace(/\s+/g, ' ').trim() });
    return '';
  }
}
