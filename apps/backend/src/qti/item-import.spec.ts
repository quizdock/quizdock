import { type ImportedItem, importItem } from './item-import';
import { writePreset } from './preset-item';
import { qtiRuntime } from './qti-runtime';

const TEMPLATES = 'https://purl.imsglobal.org/spec/qti/v3p0/rptemplates';
const template = (name: string) => `<qti-response-processing template="${TEMPLATES}/${name}.xml"/>`;
const MATCH = template('match_correct');
const MAP = template('map_response');
const correct = (...values: string[]) =>
  `<qti-correct-response>${values.map((v) => `<qti-value>${v}</qti-value>`).join('')}</qti-correct-response>`;
const mapping = (entries: Record<string, number>, attributes = 'default-value="0"') =>
  `<qti-mapping ${attributes}>${Object.entries(entries)
    .map(([k, v]) => `<qti-map-entry map-key="${k}" mapped-value="${v}" case-sensitive="true"/>`)
    .join('')}</qti-mapping>`;

interface Parts {
  cardinality?: string;
  base?: string;
  key?: string;
  body: string;
  processing?: string;
  before?: string;
  after?: string;
  attributes?: string;
}
const item = ({
  cardinality = 'single',
  base = 'identifier',
  key = '',
  body,
  processing = MATCH,
  before = '',
  after = '',
  attributes = '',
}: Parts) =>
  `<?xml version="1.0" encoding="UTF-8"?>
<qti-assessment-item xmlns="http://www.imsglobal.org/xsd/imsqtiasi_v3p0" identifier="i1" title="The title" adaptive="false" time-dependent="false" ${attributes}>
<qti-response-declaration identifier="RESPONSE" cardinality="${cardinality}" base-type="${base}">${key}</qti-response-declaration>
<qti-outcome-declaration identifier="SCORE" cardinality="single" base-type="float"><qti-default-value><qti-value>0</qti-value></qti-default-value></qti-outcome-declaration>${before}
<qti-item-body>${body}</qti-item-body>${processing}${after}</qti-assessment-item>`;
const choices = (texts: Record<string, string>, attributes = '', prompt = 'Which one?') =>
  `<qti-choice-interaction response-identifier="RESPONSE" ${attributes}><qti-prompt>${prompt}</qti-prompt>${Object.entries(
    texts,
  )
    .map(([id, t]) => `<qti-simple-choice identifier="${id}">${t}</qti-simple-choice>`)
    .join('')}</qti-choice-interaction>`;
const CITIES = { A: 'Paris', B: 'Lyon', C: 'Nice' };
const entry = '<qti-text-entry-interaction response-identifier="RESPONSE"/>';

const imported = (xml: string): ImportedItem => {
  const read = importItem(xml);
  if ('left' in read) throw new Error(`left out: ${read.left} ${read.interaction ?? ''}`);
  return read.imported;
};
const left = (xml: string) => {
  const read = importItem(xml);
  return 'left' in read ? [read.left, read.interaction].filter(Boolean).join(' ') : 'imported';
};
const right = ({ question }: ImportedItem) =>
  question.options.filter((o) => o.isCorrect).map((o) => o.text);

describe('another tool’s item as a question', () => {
  it('a choice of one: its texts, its right answer, nothing changed', () => {
    const read = imported(item({ key: correct('B'), body: choices(CITIES, 'max-choices="1"') }));
    expect(read.question).toMatchObject({
      type: 'single_choice',
      prompt: 'Which one?',
      scoring: 'standard',
    });
    expect(read.question.options.map((o) => o.text)).toEqual(['Paris', 'Lyon', 'Nice']);
    expect(right(read)).toEqual(['Lyon']);
    expect(read.changes).toEqual([]);
    // It is then one of QuizDock's items, valid for the engine.
    expect(qtiRuntime.validate(writePreset(read.question)!)).toMatchObject({ ok: true });
  });

  it('several right answers: all or nothing, or each one counted when the item counts them', () => {
    const body = choices(CITIES, 'max-choices="0"');
    const all = imported(item({ cardinality: 'multiple', key: correct('A', 'C'), body }));
    expect(all.question).toMatchObject({ type: 'multiple_choice', scoring: 'standard' });
    expect(right(all)).toEqual(['Paris', 'Nice']);
    const counted = imported(
      item({
        cardinality: 'multiple',
        key:
          correct('A', 'C') + mapping({ A: 1, B: -1, C: 1 }, 'lower-bound="0" default-value="0"'),
        body,
        processing: MAP,
      }),
    );
    expect(counted.question.scoring).toBe('partial');
    expect([all.changes, counted.changes]).toEqual([[], []]);
  });

  it('answers worth more than others take the nearest grading, and it is said', () => {
    const weighted = imported(
      item({
        cardinality: 'multiple',
        key: correct('A', 'C') + mapping({ A: 3, C: 1 }, 'lower-bound="0" default-value="0"'),
        body: choices(CITIES, 'max-choices="0"'),
        processing: MAP,
      }),
    );
    expect(right(weighted)).toEqual(['Paris', 'Nice']);
    expect(weighted.changes).toEqual([{ code: 'weights' }]);
    // One right answer, another worth half of it.
    const half = imported(
      item({
        key: mapping({ A: 1, B: 0.5 }),
        body: choices(CITIES, 'max-choices="1"'),
        processing: MAP,
      }),
    );
    expect(right(half)).toEqual(['Paris']);
    expect(half.changes).toEqual([{ code: 'weights' }]);
  });

  it('reads how it grades from rules of any form', () => {
    const rules = `<qti-response-processing><qti-response-condition><qti-response-if><qti-match><qti-variable identifier="RESPONSE"/><qti-base-value base-type="identifier">C</qti-base-value></qti-match><qti-set-outcome-value identifier="SCORE"><qti-base-value base-type="float">10</qti-base-value></qti-set-outcome-value></qti-response-if></qti-response-condition></qti-response-processing>`;
    const read = imported(
      // Its response goes by any name when its rules are its own.
      item({ body: choices(CITIES, 'max-choices="1"'), processing: rules }).replaceAll(
        'RESPONSE',
        'ANSWER',
      ),
    );
    expect(right(read)).toEqual(['Nice']);
    expect(read.changes).toEqual([]);
  });

  it('a choice with neither key nor grading is a poll; graded elsewhere, its key is kept', () => {
    const body = choices(CITIES, 'max-choices="1"');
    expect(imported(item({ body, processing: '' }))).toMatchObject({
      question: { type: 'poll' },
      changes: [],
    });
    const elsewhere = imported(item({ key: correct('A'), body, processing: '' }));
    expect(right(elsewhere)).toEqual(['Paris']);
    expect(elsewhere.changes).toEqual([{ code: 'grading' }]);
  });

  it('a grading the engine cannot read leaves the key the item gives, and it is said', () => {
    const own = '<qti-response-processing template="https://example.org/rptemplates/own.xml"/>';
    const body = choices(CITIES, 'max-choices="1"');
    const read = imported(item({ key: correct('B'), body, processing: own }));
    expect(right(read)).toEqual(['Lyon']);
    expect(read.changes).toEqual([{ code: 'grading' }]);
    // Without a key either, nothing says what is right: it is no poll.
    expect(left(item({ body, processing: own }))).toBe('no_answer');
  });

  it('what the engine would refuse of its feedback or its look does not lose the question', () => {
    const read = imported(
      item({
        key: correct('B'),
        body: `<p class="own" data-x="1">Look</p>${choices(CITIES, 'max-choices="1" data-own="x"')}`,
        // As ONYX writes them: a feedback shown by a boolean.
        before:
          '<qti-outcome-declaration identifier="F" cardinality="single" base-type="boolean"/>',
        after:
          '<qti-modal-feedback outcome-identifier="F" identifier="true" show-hide="show">Well done.</qti-modal-feedback>',
      }),
    );
    expect(right(read)).toEqual(['Lyon']);
    expect(read).toMatchObject({ changes: [], explanation: 'Well done.' });
  });

  it('choices the item shuffles are shuffled once, the same way each time, the fixed ones left', () => {
    const texts = { A: 'a', B: 'b', C: 'c', D: 'd', E: 'e', F: 'f' };
    const xml = item({
      key: correct('A'),
      body: choices(texts, 'max-choices="1" shuffle="true"').replace(
        'identifier="F"',
        'identifier="F" fixed="true"',
      ),
    });
    const order = imported(xml).question.options.map((o) => o.text);
    expect(order).not.toEqual(Object.values(texts));
    expect([...order].sort()).toEqual(Object.values(texts));
    expect(order.at(-1)).toBe('f');
    expect(imported(xml).question.options.map((o) => o.text)).toEqual(order);
    expect(right(imported(xml))).toEqual(['a']);
  });

  it('pictures alone are an image choice, with their words', () => {
    const picture = (n: string) => `<img src="images/${n}.png" alt="A ${n}"/>`;
    const body = (texts: Record<string, string>) => choices(texts, 'max-choices="1"');
    const read = imported(
      item({ key: correct('B'), body: body({ A: picture('cat'), B: picture('dog') }) }),
    );
    expect(read.question.type).toBe('image_choice');
    expect(read.question.options.map((o) => o.picture)).toEqual([
      { src: 'images/cat.png', alt: 'A cat' },
      { src: 'images/dog.png', alt: 'A dog' },
    ]);
    // With words too, or three of them: QuizDock shows no such answers.
    const others: Record<string, string>[] = [
      { A: `Cat ${picture('cat')}`, B: `Dog ${picture('dog')}` },
      { A: picture('a'), B: picture('b'), C: picture('c') },
    ];
    for (const texts of others) {
      expect(left(item({ key: correct('B'), body: body(texts) }))).toBe('choice_pictures');
    }
  });

  const order = (attributes = '') =>
    choices(CITIES, attributes).replaceAll('qti-choice-interaction', 'qti-order-interaction');

  it('an order keeps its right one, never shown in it', () => {
    const read = imported(
      item({ cardinality: 'ordered', key: correct('C', 'A', 'B'), body: order() }),
    );
    expect(read.question).toMatchObject({ type: 'ordering', scoring: 'standard' });
    expect(read.question.options.map((o) => [o.text, o.correctOrderIndex])).toEqual([
      ['Paris', 1],
      ['Lyon', 2],
      ['Nice', 0],
    ]);
    const given = imported(
      item({ cardinality: 'ordered', key: correct('A', 'B', 'C'), body: order() }),
    );
    expect(given.question.options.map((o) => o.correctOrderIndex)).toEqual([1, 2, 0]);
    expect([read.changes, given.changes]).toEqual([[], []]);
    expect(left(item({ cardinality: 'ordered', key: correct('A', 'B'), body: order() }))).toBe(
      'partial_order',
    );
  });

  const match = (rights: string[], processing = MATCH, key = ['F P', 'I R', 'S M'], more = '') =>
    item({
      cardinality: 'multiple',
      base: 'directedPair',
      key: correct(...key) + more,
      processing,
      body: `<qti-match-interaction response-identifier="RESPONSE" max-associations="3"><qti-prompt>Which?</qti-prompt>${[
        ['F:France', 'I:Italy', 'S:Spain'],
        rights,
      ]
        .map(
          (set) =>
            `<qti-simple-match-set>${set
              .map((c) => c.split(':'))
              .map(
                ([id, text]) =>
                  `<qti-simple-associable-choice identifier="${id}" match-max="1">${text}</qti-simple-associable-choice>`,
              )
              .join('')}</qti-simple-match-set>`,
        )
        .join('')}</qti-match-interaction>`,
    });
  const CAPITALS = ['R:<b>Rome</b>', 'M:Madrid', 'P:Paris'];

  it('two lists that go one to one are a match, graded whole or by pair', () => {
    const read = imported(match(CAPITALS));
    expect(read.question).toMatchObject({
      type: 'matching',
      prompt: 'Which?',
      scoring: 'standard',
    });
    expect(read.question.options.map((o) => [o.text, o.match])).toEqual([
      ['France', { text: 'Paris', place: 2 }],
      ['Italy', { text: '**Rome**', place: 0 }],
      ['Spain', { text: 'Madrid', place: 1 }],
    ]);
    const each = mapping({ 'F P': 2, 'I R': 2, 'S M': 2 });
    const share = imported(match(CAPITALS, MAP, undefined, each));
    expect(share.question.scoring).toBe('partial');
    expect([read.changes, share.changes]).toEqual([[], []]);
    const uneven = mapping({ 'F P': 1, 'I R': 1, 'S M': 4 });
    expect(imported(match(CAPITALS, MAP, undefined, uneven))).toMatchObject({
      question: { scoring: 'partial' },
      changes: [{ code: 'pair_share' }],
    });
  });

  it('two lists that do not go one to one are left', () => {
    // One too many on the right; two for the same one; one with none.
    expect(left(match([...CAPITALS, 'B:Berlin']))).toBe('pairs');
    expect(left(match(CAPITALS, MATCH, ['F P', 'I P', 'S M']))).toBe('pairs');
    expect(left(match(CAPITALS, MATCH, ['F P', 'I R']))).toBe('pairs');
    expect(left(match(CAPITALS, MATCH, []))).toBe('no_answer');
    expect(left(match(['R:<img src="r.png" alt="Rome"/>', 'M:Madrid', 'P:Paris']))).toBe(
      'choice_pictures',
    );
  });

  it('a typed text accepts what the item accepts, and says what was worth less', () => {
    const read = imported(
      item({
        base: 'string',
        key: correct('York') + mapping({ York: 1, york: 0.5, Jorvik: 0.25, Leeds: 0 }),
        body: `<p>Which city?</p><p>${entry}</p>`,
        processing: MAP,
      }),
    );
    expect(read.question).toMatchObject({
      type: 'text_input',
      prompt: 'Which city?',
      acceptedAnswers: ['York', 'Jorvik'],
    });
    expect(read.changes).toEqual([
      { code: 'answer_worth', answer: 'york', percent: 50 },
      { code: 'answer_worth', answer: 'Jorvik', percent: 25 },
    ]);
  });

  const within = (tolerance: string, mode = 'absolute') =>
    `<qti-response-processing><qti-response-condition><qti-response-if><qti-equal tolerance-mode="${mode}" ${tolerance ? `tolerance="${tolerance}"` : ''}><qti-correct identifier="RESPONSE"/><qti-variable identifier="RESPONSE"/></qti-equal><qti-set-outcome-value identifier="SCORE"><qti-base-value base-type="float">1</qti-base-value></qti-set-outcome-value></qti-response-if></qti-response-condition></qti-response-processing>`;
  it.each([
    ['exact', '', 'exact', 0, []],
    ['a margin', '5', 'absolute', 5, []],
    ['a share of the target', '10', 'relative', 20, []],
    ['two different margins', '2 5', 'absolute', 5, [{ code: 'tolerance' }]],
  ])('a number, %s', (_, tolerance, mode, expected, changes) => {
    const read = imported(
      item({
        base: 'float',
        key: correct('200'),
        body: `<p>How many? ${entry}</p>`,
        processing: within(tolerance, mode),
      }),
    );
    expect(read.question).toMatchObject({
      type: 'numeric',
      prompt: 'How many?',
      numericValue: 200,
      numericTolerance: expected,
    });
    expect(read.changes).toEqual(changes);
  });

  it('a gap within a sentence shows as one', () => {
    const read = imported(
      item({
        base: 'string',
        key: correct('Paris'),
        body: `<p>The city of ${entry} is in France.</p>`,
      }),
    );
    expect(read.question.prompt).toBe('The city of … is in France.');
  });
});

describe('an item’s content', () => {
  const prompt = (body: string) =>
    imported(item({ key: correct('A'), body: body + choices(CITIES, 'max-choices="1"', 'Go') }))
      .question.prompt;

  it('keeps its paragraphs, marks and lists, as Markdown', () => {
    expect(prompt('<p>Look at <b>this </b>and <em>that</em>:<br/>now</p>')).toBe(
      'Look at **this** and *that*:  \nnow\n\nGo',
    );
    expect(prompt('<ul><li>one</li><li>two<ol><li>deep</li></ol></li></ul>')).toBe(
      '- one\n- two\n   1. deep\n\nGo',
    );
    expect(prompt('<p>H<sub>2</sub>O, x<sup>2</sup>, <code>a_b</code></p>')).toBe(
      'H₂O, x², `a_b`\n\nGo',
    );
    expect(prompt('<h2>Part</h2><div><p>a&nbsp;&amp; b</p></div>')).toBe('**Part**\n\na & b\n\nGo');
  });

  it('shows a text as written, whatever Markdown would make of it', () => {
    expect(prompt('<p>1. snake_case_name, 2*3*4, a &lt;b&gt;</p>')).toBe(
      '1\\. snake\\_case\\_name, 2\\*3\\*4, a \\<b>\n\nGo',
    );
  });

  it('its picture is the question’s; the one feedback of the whole item, its explanation', () => {
    const read = imported(
      item({
        key: correct('A'),
        body: `<p><img src="p.png" alt="A map"/></p>${choices(CITIES, 'max-choices="1"')}`,
        before:
          '<qti-outcome-declaration identifier="F" cardinality="single" base-type="identifier"/>',
        after:
          '<qti-modal-feedback outcome-identifier="F" identifier="x" show-hide="show"><qti-content-body><p>Because.</p></qti-content-body></qti-modal-feedback>',
      }),
    );
    expect(read.picture).toEqual({ src: 'p.png', alt: 'A map' });
    expect(read.explanation).toBe('Because.');
  });

  it.each([
    ['formula', '<p>x <math xmlns="http://www.w3.org/1998/Math/MathML"><mi>x</mi></math></p>'],
    ['formula', '<p>x<sub>max</sub></p>'],
    ['table', '<table><tbody><tr><td>1</td></tr></tbody></table>'],
    ['picture', '<p><img src="a.png" alt=""/><img src="b.png" alt=""/></p>'],
    ['sound_or_video', '<p><audio src="a.mp3"/></p>'],
  ])('is not asked with a part missing: %s', (reason, body) => {
    expect(left(item({ key: correct('A'), body: body + choices(CITIES, 'max-choices="1"') }))).toBe(
      reason,
    );
  });
});

describe('an item left out says why', () => {
  const body = choices(CITIES, 'max-choices="1"');
  it.each([
    [
      'interaction slider',
      item({
        base: 'float',
        body: '<qti-slider-interaction response-identifier="RESPONSE" lower-bound="0" upper-bound="9"/>',
      }),
    ],
    ['several', item({ key: correct('A'), body: body + body })],
    ['no_question', item({ body: '<p>Read this.</p>' })],
    ['steps', item({ key: correct('A'), body }).replace('adaptive="false"', 'adaptive="true"')],
    [
      'random',
      item({
        key: correct('A'),
        body,
        before:
          '<qti-template-declaration identifier="N" cardinality="single" base-type="integer"/>',
      }),
    ],
    ['no_answer', item({ base: 'string', body: `<p>${entry}</p>`, processing: '' })],
    ['unreadable', '<quiz/>'],
    ['unreadable', 'not xml <'],
    ['unreadable', `<!DOCTYPE x [<!ENTITY a "b">]>${item({ key: correct('A'), body }).slice(39)}`],
  ])('%s', (reason, xml) => {
    expect(left(xml)).toBe(reason);
  });

  it('names it by its title', () => {
    expect(importItem(item({ body: '<p>Read this.</p>' })).title).toBe('The title');
  });
});
