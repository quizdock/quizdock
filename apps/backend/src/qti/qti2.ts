/**
 * QTI 2.1 and 2.2 brought to QTI 3 (SPECIFICATIONS-ANSWER-MODEL §8 quater, 4c), the only
 * version kept: the same elements under new names (`choiceInteraction` is
 * `qti-choice-interaction`, `maxChoices` is `max-choices`), written again tag by tag so that
 * the rest stays as it is, its spaces included.
 */

const QTI3 = 'http://www.imsglobal.org/xsd/imsqtiasi_v3p0';
const TEMPLATES = 'https://purl.imsglobal.org/spec/qti/v3p0/rptemplates';
const STANDARD_TEMPLATES = new Set(['match_correct', 'map_response', 'map_response_point']);

/** What QTI 2 borrows from HTML: QTI 3 writes them the same. */
const HTML = new Set(
  (
    'a abbr acronym address article aside audio b bdi bdo big blockquote br caption cite code col colgroup dd dfn ' +
    'div dl dt em figcaption figure footer h1 h2 h3 h4 h5 h6 header hr i img kbd label li nav object ol p param pre ' +
    'q rb rp rt ruby samp section small source span strong sub sup table tbody td tfoot th thead tr track tt ul var video'
  ).split(' '),
);
/** Languages of their own within an item: nothing in them is QTI's. */
const FOREIGN = new Set(['math', 'svg']);

const kebab = (name: string) => name.replace(/([a-z0-9])([A-Z])/g, '$1-$2').toLowerCase();

/** A comment, a CDATA section, an instruction, or a tag with its attributes. */
const MARKUP =
  /<!--[\s\S]*?-->|<!\[CDATA\[[\s\S]*?\]\]>|<\?[\s\S]*?\?>|<(\/?)([A-Za-z_][\w.:-]*)((?:\s+[\w:.-]+\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*(\/?)>/g;
const ATTRIBUTE = /([\w:.-]+)(\s*=\s*)("[^"]*"|'[^']*')/g;

/** Whether a document is an item or a test of QTI 2. */
export const isQti2 = (xml: string): boolean => /<assessment(?:Item|Test)[\s>]/.test(xml);

/** Whether a document is QTI 1.2: another model, which has no such correspondence. */
export const isQti1 = (xml: string): boolean => /<(?:\w+:)?questestinterop[\s>]/.test(xml);

/** A QTI 2 document as QTI 3; any other is given back as it is. */
export function toQti3(xml: string): string {
  if (!isQti2(xml)) return xml;
  /** How deep in a language of its own, and in a block left out. */
  let foreign = 0;
  let dropped = 0;
  let at = 0;
  let out = '';
  const write = (text: string) => {
    if (dropped === 0) out += text;
  };
  for (const match of xml.matchAll(MARKUP)) {
    const [markup, close, name, attributes = '', empty] = match;
    write(xml.slice(at, match.index));
    at = match.index + markup.length;
    if (!name) {
      write(markup);
      continue;
    }
    const local = name.slice(name.indexOf(':') + 1);
    if (FOREIGN.has(local)) {
      write(markup);
      if (!empty) foreign += close ? -1 : 1;
      continue;
    }
    if (foreign > 0 || HTML.has(name) || name.includes(':')) {
      write(markup);
      continue;
    }
    if (name === 'rubricBlock') {
      // Told to who takes the test, a text like another; to who marks it, no part of the question.
      if (close) {
        if (dropped > 0) dropped -= 1;
        else write('</div>');
      } else if (dropped > 0 || !/\bview\s*=\s*["'][^"']*\bcandidate\b/.test(attributes)) {
        if (!empty) dropped += 1;
      } else {
        write(empty ? '' : '<div>');
      }
      continue;
    }
    write(`<${close}qti-${kebab(name)}${attributes.replace(ATTRIBUTE, attribute)}${empty}>`);
  }
  write(xml.slice(at));
  return out;
}

function attribute(written: string, name: string, equal: string, value: string): string {
  if (name === 'xmlns') return `${name}${equal}"${QTI3}"`;
  // The schemas of the version it leaves.
  if (name === 'xsi:schemaLocation') return '';
  if (name.includes(':')) return written;
  if (name === 'template') {
    const template = value
      .slice(1, -1)
      .split('/')
      .pop()!
      .replace(/\.xml$/, '');
    if (STANDARD_TEMPLATES.has(template)) return `${name}${equal}"${TEMPLATES}/${template}.xml"`;
  }
  return `${kebab(name)}${equal}${value}`;
}
