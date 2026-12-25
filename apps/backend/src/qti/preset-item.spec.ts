import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { QUESTION_TYPES, capabilitiesOf, fieldsOf, scoringsOf } from '@quiz-dock/contracts';
import { ulid } from 'ulid';
import { fromBundle } from '../quizzes/portable/quiz-bundle';
import { parseBundle } from '../quizzes/portable/step-bundle';
import { loadSamples } from '../quizzes/samples/samples';
import type { ItemOption, ItemQuestion } from './item-xml';
import { readPreset, writePreset } from './preset-item';
import { itemMediaId, itemQuestionOf, type ItemRows } from './question-item';
import { qtiRuntime } from './qti-runtime';

/**
 * A question written as its item and read back (SPECIFICATIONS-ANSWER-MODEL §8 bis, step
 * 2a): nothing an author wrote may be lost on the way, in a draft neither.
 */

const ID = '01JFAQ00000000000000000000';

const option = (over: Partial<ItemOption> = {}): ItemOption => ({
  id: ulid(),
  text: '',
  picture: null,
  isCorrect: false,
  correctOrderIndex: null,
  fields: {},
  ...over,
});

const base = (type: string, over: Partial<ItemQuestion> = {}): ItemQuestion => ({
  id: ID,
  type,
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

const roundTrip = (q: ItemQuestion) => readPreset(writePreset(q)!, q.type);

/** Every type, with each configuration and each scoring its item can say. */
const CONFIGURATIONS = QUESTION_TYPES.flatMap((type) =>
  [false, true]
    .filter((multi) => !multi || type === 'image_choice')
    .flatMap((multiSelect) =>
      (['standard', ...scoringsOf(type, { multiSelect })] as const)
        .filter((s): s is ItemQuestion['scoring'] => s !== 'closest')
        .map((scoring) => ({ type, multiSelect, scoring })),
    ),
);

/** Texts that XML, or a reader of it, is prone to change. */
const HOSTILE = [
  '',
  ' ',
  '  two  spaces  ',
  'line\nbreak\n\nand\ttab',
  'carriage\r\nreturn\r',
  '<b>markup</b> & "quotes" \'single\' ]]> <!-- no -->',
  '&amp; &lt; &#65;',
  '**markdown** ![x](media:01JFA) {title}',
  'éàü ÇŒ ß İ ı',
  '日本語 العربية हिन्दी',
  '🎉👩‍👩‍👧 𝔘',
  '\u00a0nbsp\u200b\ufeff',
  'C_01JFA Q_01JFA',
];

/** A question of a configuration, `seed` picking its texts, its key and its count of options. */
function questionOf(c: (typeof CONFIGURATIONS)[number], seed: number): ItemQuestion {
  const caps = capabilitiesOf(c.type, c);
  const text = (i: number) => HOSTILE[(seed + i * 5) % HOSTILE.length];
  const count = caps.options ? seed % 9 : 0;
  // A permutation of the places: i × k + seed, k prime with every count up to 8 but 7.
  const step = count === 5 ? 3 : 5;
  return base(c.type, {
    ...c,
    prompt: text(0),
    numericValue: caps.fields.has('numeric') ? [null, 0, -1.5, 1e-7, 1e21, 0.1][seed % 6] : null,
    numericTolerance: caps.fields.has('numeric') ? [null, 0, 0.1, 1e-9, 250][seed % 5] : null,
    options: Array.from({ length: count }, (_, i) =>
      option({
        text: caps.mediaOptions ? '' : text(i + 1),
        picture: caps.mediaOptions
          ? [{ src: `media/${ulid()}`, alt: text(i + 2) }, { src: '', alt: 'words' }, null][
              (seed + i) % 3
            ]
          : null,
        isCorrect: caps.fields.has('isCorrect') && ((seed + i) * 7) % 3 === 0,
        correctOrderIndex: caps.fields.has('correctOrderIndex') ? (i * step + seed) % count : null,
        fields: {},
        ...(caps.own.some((f) => f.name === 'match')
          ? { fields: fieldsOf({ match: text(i + 4) }, caps.own), place: (i * step + seed) % count }
          : {}),
      }),
    ),
    acceptedAnswers: caps.fields.has('acceptedAnswers')
      ? Array.from({ length: seed % 5 }, (_, i) => text(i + 3))
      : [],
  });
}

describe('a preset’s item read back', () => {
  it.each(CONFIGURATIONS)('$type, several $multiSelect, $scoring: gives the question', (c) => {
    // Enough seeds for every text, count and key to meet; drafts come with them (no
    // option, no key, no target, no tolerance).
    for (let seed = 0; seed < 13 * 9; seed += 1) {
      const q = questionOf(c, seed);
      expect(roundTrip(q)).toEqual(q);
    }
  });

  it('keeps the parts of a draft the engine would refuse to grade', () => {
    const drafts = [
      base('single_choice', { prompt: 'No option yet' }),
      base('single_choice', {
        prompt: 'Two right, one allowed',
        options: [option({ isCorrect: true }), option({ isCorrect: true })],
      }),
      base('multiple_choice', { scoring: 'partial', options: [option(), option()] }),
      base('text_input', { scoring: 'lenient' }),
      base('numeric', { numericTolerance: 5 }),
      base('numeric', { numericValue: 5 }),
    ];
    for (const q of drafts) expect(roundTrip(q)).toEqual(q);
    // Stored must be readable; played must be valid.
    expect(qtiRuntime.validate(writePreset(drafts[0])!).ok).toBe(false);
    expect(qtiRuntime.validate(writePreset(drafts[1])!).ok).toBe(false);
  });

  it('writes line breaks so that any XML reader gives them back, not only this engine', () => {
    // XML reads a bare CR as a LF, and a line break or a tab in an attribute as a space.
    const xml = writePreset(
      base('image_choice', {
        prompt: 'a\r\nb',
        options: [option({ picture: { src: '', alt: 'c\r\n\td' } })],
      }),
    )!;
    expect(xml).toContain('<qti-prompt>a&#13;\nb</qti-prompt>');
    expect(xml).toContain('alt="c&#13;&#10;&#9;d"');
  });

  it('is another preset’s to nobody else: a type reads its own items only', () => {
    const order = writePreset(
      base('ordering', {
        options: [option({ correctOrderIndex: 1 }), option({ correctOrderIndex: 0 })],
      }),
    )!;
    expect(readPreset(order, 'ordering')).not.toBeNull();
    for (const type of ['single_choice', 'multiple_choice', 'numeric', 'poll']) {
      expect(readPreset(order, type)).toBeNull();
    }
  });

  it('leaves another tool’s item, or an edited one, alone', () => {
    const foreign = readFileSync(
      join(__dirname, 'testing', 'items', 'choice-multiple.xml'),
      'utf8',
    );
    for (const type of QUESTION_TYPES) expect(readPreset(foreign, type)).toBeNull();
    const own = writePreset(
      base('single_choice', { options: [option({ isCorrect: true }), option()] }),
    )!;
    // A part no preset holds: read as the preset, it would be lost.
    expect(
      readPreset(own.replace('max-choices="1"', 'max-choices="1" shuffle="true"'), 'single_choice'),
    ).toBeNull();
    expect(
      readPreset(own.replace('</qti-item-body>', '<p>More</p></qti-item-body>'), 'single_choice'),
    ).toBeNull();
    expect(readPreset('not xml', 'single_choice')).toBeNull();
    expect(readPreset('<qti-assessment-item', 'single_choice')).toBeNull();
  });
});

describe('a question’s rows and its item say the same', () => {
  const samples = loadSamples();

  it('finds the shipped samples', () => expect(samples.length).toBeGreaterThan(10));

  it.each(samples.map((s) => [s.key, s] as const))('%s: every question', (_key, sample) => {
    const parsed = parseBundle(sample.manifest);
    if (!parsed.success) throw parsed.error;
    const ids = new Map<string, string>();
    const { questions } = fromBundle(
      parsed.data,
      (path) => ids.get(path) ?? ids.set(path, ulid()).get(path)!,
      (path) => (path.endsWith('.mp3') ? 'audio' : 'image'),
    );
    expect(questions.length).toBeGreaterThan(0);
    for (const q of questions) {
      const rows = {
        ...q,
        id: ulid(),
        numericValue: q.numericValue ?? null,
        numericTolerance: q.numericTolerance ?? null,
        options: q.options.map((o) => ({
          id: ulid(),
          text: o.text ?? null,
          mediaId: o.mediaId ?? null,
          alt: o.alt ?? null,
          isCorrect: o.isCorrect,
          correctOrderIndex: o.correctOrderIndex ?? null,
        })),
      } as ItemRows;
      const xml = writePreset(itemQuestionOf(rows))!;
      // A sample is ready to be played: its item is valid, and read back as its rows.
      expect(qtiRuntime.validate(xml).issues.filter((i) => i.severity === 'error')).toEqual([]);
      const read = readPreset(xml, q.type)!;
      expect(read.prompt).toBe(q.prompt);
      expect(read.multiSelect).toBe(q.multiSelect);
      expect(read.scoring).toBe(q.scoring === 'closest' ? 'standard' : q.scoring);
      expect(read.numericValue).toBe(rows.numericValue);
      expect(read.numericTolerance).toBe(rows.numericTolerance);
      expect(read.acceptedAnswers).toEqual(q.acceptedAnswers.map((a) => a.text));
      expect(
        read.options.map((o) => ({
          id: o.id,
          text: o.text || null,
          mediaId: o.picture ? itemMediaId(o.picture.src) : null,
          alt: o.picture?.alt || null,
          isCorrect: o.isCorrect,
          correctOrderIndex: o.correctOrderIndex,
        })),
      ).toEqual(rows.options);
    }
  });
});
