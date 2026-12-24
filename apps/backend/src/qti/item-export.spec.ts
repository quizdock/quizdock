import { QUESTION_TYPES } from '@quiz-dock/contracts';
import { exportItem, type ItemToExport } from './item-export';
import { importItem } from './item-import';
import type { ImportedItem } from './item-reader';
import type { ItemQuestion } from './item-xml';
import { qtiRuntime } from './qti-runtime';

const option = (id: string, text: string, over: Partial<ItemQuestion['options'][number]> = {}) => ({
  id,
  text,
  picture: null,
  isCorrect: false,
  correctOrderIndex: null,
  fields: {},
  ...over,
});
const question = (over: Partial<ItemQuestion>): ItemQuestion => ({
  id: '01AAAAAAAAAAAAAAAAAAAAAAAA',
  type: 'single_choice',
  prompt: 'Which one?',
  scoring: 'standard',
  multiSelect: false,
  numericValue: null,
  numericTolerance: null,
  options: [],
  acceptedAnswers: [],
  fields: {},
  ...over,
});
const CITIES = [
  option('a', 'Paris', { isCorrect: true }),
  option('b', 'Lyon'),
  option('c', 'Nice'),
];
const PICTURES = CITIES.slice(0, 2).map((o, i) => ({
  ...o,
  text: '',
  picture: { src: `../media/${o.id}.png`, alt: `Picture ${i}` },
}));
const ORDERED = CITIES.map((o, i) => ({ ...o, isCorrect: false, correctOrderIndex: (i + 1) % 3 }));

const PAIRED = CITIES.map((o, i) => ({
  ...o,
  isCorrect: false,
  fields: { match: ['France *north*', 'Rhône', 'Var'][i] },
  place: (i + 1) % 3,
}));

/** One complete question of each type, and of each of its gradings. */
const SAMPLES: Record<string, ItemQuestion> = {
  single_choice: question({ options: CITIES }),
  true_false: question({ type: 'true_false', options: CITIES.slice(0, 2) }),
  multiple_choice: question({ type: 'multiple_choice', options: CITIES }),
  'multiple_choice partial': question({
    type: 'multiple_choice',
    scoring: 'partial',
    options: CITIES.map((o, i) => ({ ...o, isCorrect: i < 2 })),
  }),
  image_choice: question({ type: 'image_choice', options: PICTURES }),
  ordering: question({ type: 'ordering', options: ORDERED }),
  'ordering partial': question({ type: 'ordering', scoring: 'partial', options: ORDERED }),
  text_input: question({ type: 'text_input', acceptedAnswers: ['Évian', 'Evian-les-Bains'] }),
  numeric: question({ type: 'numeric', numericValue: 42.5, numericTolerance: 2 }),
  matching: question({ type: 'matching', options: PAIRED }),
  'matching partial': question({ type: 'matching', scoring: 'partial', options: PAIRED }),
  poll: question({ type: 'poll', options: CITIES.map((o) => ({ ...o, isCorrect: false })) }),
};
const exported = (q: ItemQuestion, over: Partial<ItemToExport> = {}) =>
  exportItem({
    question: q,
    explanation: null,
    media: {},
    language: 'fr',
    pictureSrc: () => null,
    ...over,
  })!;
const back = (xml: string): ImportedItem => {
  const read = importItem(xml);
  if ('left' in read) throw new Error(read.left);
  return read.imported;
};

describe('a question as an item for another tool', () => {
  it('has a sample of every type', () => {
    expect(Object.values(SAMPLES).map((q) => q.type)).toEqual(
      expect.arrayContaining([...QUESTION_TYPES]),
    );
  });

  it.each(Object.entries(SAMPLES))('%s: valid, in QTI alone, and read back the same', (_, q) => {
    const xml = exported(q);
    expect(qtiRuntime.validate(xml)).toEqual({ ok: true, issues: [] });
    // Another engine has none of QuizDock's operators.
    expect(xml).not.toMatch(/custom-operator|quizdock/i);
    expect(xml).toContain('xml:lang="fr"');
    const read = back(xml);
    expect(read.changes).toEqual([]);
    // A true or false is a choice of two: QTI says no more.
    const type = q.type === 'true_false' ? 'single_choice' : q.type;
    expect(read.question).toEqual({
      ...q,
      id: 'import',
      type,
      options: q.options.map((o) => ({ ...o, id: `C_${o.id}` })),
    });
  });

  it('a typed text is accepted with or without its case and its accents', () => {
    const xml = exported(SAMPLES.text_input);
    const credit = (answer: string) => qtiRuntime.score(xml, { RESPONSE: answer }).credit;
    expect(['Évian', 'evian', 'ÉVIAN', 'evian-les-bains'].map(credit)).toEqual([1, 1, 1, 1]);
    expect(credit('Evin')).toBe(0);
    // Typos tolerated are not said: the exact texts are.
    expect(exported({ ...SAMPLES.text_input, scoring: 'lenient' })).toBe(xml);
  });

  it('its texts are HTML, their marks and lists kept, the rest as its words', () => {
    const xml = exported(
      question({
        prompt:
          'Look at **this** & `that`:\n\n- one\n- <b>two</b>\n\n[a link](https://x.org) 2\\*3',
        options: [option('a', '*Paris* <3', { isCorrect: true }), option('b', 'Lyon')],
      }),
    );
    expect(xml).toContain('<p>Look at <strong>this</strong> &amp; <code>that</code>:</p>');
    expect(xml).toContain('<ul>');
    expect(xml).toContain('&lt;b&gt;two&lt;/b&gt;');
    expect(xml).toContain('<p>a link 2*3</p>');
    expect(xml).toContain('<em>Paris</em> &lt;3</qti-simple-choice>');
    // Several blocks stand before the interaction, one paragraph is its own prompt.
    expect(xml).not.toContain('<qti-prompt>');
    expect(exported(SAMPLES.single_choice)).toContain('<qti-prompt>Which one?</qti-prompt>');
    expect(xml).toMatch(/title="Look at this &amp; that: one &lt;b&gt;two/);
  });

  it('carries its media, the pictures of its text, and its explanation', () => {
    const xml = exported(SAMPLES.numeric, {
      explanation: 'Because of **this**.',
      media: {
        picture: { src: '../media/map.png', alt: 'A "map"' },
        sound: { src: '../media/a.mp3', type: 'audio/mpeg' },
      },
    });
    expect(qtiRuntime.validate(xml).ok).toBe(true);
    expect(xml).toContain('<img src="../media/map.png" alt="A &quot;map&quot;"/>');
    expect(xml).toContain(
      '<audio controls="true"><source src="../media/a.mp3" type="audio/mpeg"/></audio>',
    );
    const pictured = exported(
      question({ prompt: 'See ![Map](/api/v1/media/X) and ![Gone](/no)', options: CITIES }),
      {
        explanation: 'Because of **this**.',
        pictureSrc: (src) => (src.endsWith('X') ? '../media/x.png' : null),
      },
    );
    const read = back(pictured);
    expect(read.picture).toEqual({ src: '../media/x.png', alt: 'Map' });
    expect(read.explanation).toBe('Because of **this**.');
  });

  it('says the score its best answer earns, for a tool that shows it out of it', () => {
    const maximum = (key: string) =>
      /normal-maximum="(\d+)"/.exec(exported(SAMPLES[key]))?.[1] ?? null;
    expect(
      ['single_choice', 'multiple_choice partial', 'ordering partial', 'poll'].map(maximum),
    ).toEqual(['1', '2', '3', null]);
  });
});
