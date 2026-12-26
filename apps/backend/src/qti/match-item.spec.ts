import {
  capabilitiesOf,
  questionContentSchema,
  questionIssues,
  type QuestionContent,
} from '@quiz-dock/contracts';
import type { SnapshotQuestion } from '../game/game.types';
import { liveOf } from '../game/live-question';
import { tallyOf } from '../game/reveal';
import { questionAnswers } from '../questions/question-data';
import { exportItem } from './item-export';
import { mixedPlaces } from '../interactions/match/preset';
import { readPreset, writePreset } from './preset-item';
import { qtiRuntime } from './qti-runtime';

const ID = '01AAAAAAAAAAAAAAAAAAAAAAAA';
const PAIRS = [
  ['France', 'Paris'],
  ['Italy', 'Rome'],
  ['Spain', 'Madrid & <Toledo>'],
];
const content = (over: Record<string, unknown> = {}) =>
  questionContentSchema.parse({
    type: 'matching',
    prompt: 'Match each country with its capital.',
    scoring: 'partial',
    options: PAIRS.map(([text, match]) => ({
      text,
      fields: { match },
      color: 'red',
      shape: 'circle',
    })),
    ...over,
  });
const codes = (q: QuestionContent) => questionIssues(q).map((i) => [i.code, ...i.path].join(' '));

describe('a match (SPECIFICATIONS-ANSWER-MODEL §8 quinquies)', () => {
  it('takes two to six pairs, one text on each side', () => {
    expect([...capabilitiesOf('matching').fields]).toEqual(['options']);
    expect(capabilitiesOf('matching').own).toEqual([{ name: 'match', on: 'option', kind: 'text' }]);
    expect(codes(content())).toEqual([]);
    expect(codes(content({ options: [] }))).toEqual(['question.options.not_enough options']);
    const pairs = (n: number) =>
      Array.from({ length: n }, (_, i) => ({
        text: `l${i}`,
        fields: { match: `r${i}` },
        color: 'red',
        shape: 'circle',
      }));
    expect(codes(content({ options: pairs(6) }))).toEqual([]);
    expect(() => content({ options: pairs(7) })).toThrow(/question.options.above_max/);
  });

  it('waits for what is missing, and for texts that tell its pairs apart', () => {
    const [a, b, c] = content().options;
    expect(
      codes(content({ options: [a, { ...b, fields: { match: ' ' } }, { ...c, text: '' }] })),
    ).toEqual([
      'question.match.required options 2 text',
      'question.match.required options 1 fields match',
    ]);
    expect(codes(content({ options: [a, b, { ...c, fields: { match: 'Paris' } }] }))).toEqual([
      'question.match.repeated options 2 fields match',
    ]);
  });

  it('refuses a pair on another type', () => {
    expect(() =>
      content({ type: 'single_choice', scoring: 'standard', options: content().options }),
    ).toThrow(/question.field.not_allowed/);
  });

  it('is stored as its item, and read back the same', () => {
    const { item, options } = questionAnswers(ID, content());
    expect(qtiRuntime.validate(item!)).toMatchObject({ ok: true });
    const read = readPreset(item!, 'matching')!;
    expect(read).toMatchObject({ scoring: 'partial', prompt: content().prompt });
    expect(read.options.map((o) => [o.text, o.fields.match])).toEqual(PAIRS);
    expect(read.options.map((o) => o.id)).toEqual(options.map((o) => o.id));
    // The row holds the first side alone, and no field a column lacks.
    expect(options[0]).not.toHaveProperty('fields');
  });

  it('is stored as a draft, its missing parts with it', () => {
    for (const options of [[], content().options.map((o) => ({ ...o, fields: undefined }))]) {
      const { item } = questionAnswers(ID, content({ options }));
      expect(readPreset(item!, 'matching')?.options).toHaveLength(options.length);
    }
  });

  it('mixes the second side: every order but the one that answers, both between two', () => {
    const seen = new Set<string>();
    for (let i = 0; i < 400; i += 1) seen.add(mixedPlaces(3).join());
    expect([...seen].sort()).toEqual(['0,2,1', '1,0,2', '1,2,0', '2,0,1', '2,1,0']);
    const two = new Set(Array.from({ length: 100 }, () => mixedPlaces(2).join()));
    expect([...two].sort()).toEqual(['0,1', '1,0']);
    expect(mixedPlaces(0)).toEqual([]);
  });

  const played = (scoring = 'partial') => {
    const { item, options } = questionAnswers(ID, content({ scoring }));
    return {
      item,
      options: options.map((o) => ({ ...o, id: `C_${o.id}` })),
      acceptedAnswersNormalized: [],
    } as unknown as SnapshotQuestion;
  };

  it('plays: both sides shown, their names telling nothing, the first with its colours', () => {
    const { interaction, correct } = liveOf(played());
    expect(interaction).toMatchObject({ kind: 'match', baseType: 'directedPair', maxChoices: 3 });
    const [lefts, rights] = [0, 1].map((set) => interaction.choices.filter((c) => c.set === set));
    expect(lefts.map((c) => [c.text, c.color])).toEqual(PAIRS.map(([l]) => [l, 'red']));
    expect(rights.map((c) => c.id)).toEqual(['M_1', 'M_2', 'M_3']);
    expect(rights.map((c) => c.text).sort()).toEqual(PAIRS.map(([, r]) => r).sort());
    expect(rights.every((c) => c.color === undefined)).toBe(true);
    const text = (id: string) => interaction.choices.find((c) => c.id === id)!.text;
    expect(correct.map((v) => String(v).split(' ').map(text))).toEqual(PAIRS);
  });

  it('counts each right pair, or all of them', () => {
    const credit = (q: SnapshotQuestion, answer: string[]) =>
      qtiRuntime.score(q.item!, { RESPONSE: answer }).credit;
    const share = played();
    const right = liveOf(share).correct as string[];
    const [a, b, c] = right.map((pair) => pair.split(' '));
    const crossed = [right[0], `${b[0]} ${c[1]}`, `${c[0]} ${b[1]}`];
    expect(credit(share, right)).toBe(1);
    expect(credit(share, [...right].reverse())).toBe(1);
    expect(credit(share, crossed)).toBeCloseTo(1 / 3);
    expect(credit(share, [right[0]])).toBeCloseTo(1 / 3);
    expect(credit(share, [])).toBe(0);
    // One side given twice is no answer the item takes.
    expect(credit(share, [right[0], `${a[0]} ${b[1]}`])).toBe(0);
    const whole = played('standard');
    expect(credit(whole, liveOf(whole).correct as string[])).toBe(1);
    expect(credit(whole, (liveOf(whole).correct as string[]).slice(0, 2))).toBe(0);
  });

  it('says how many made each pair', () => {
    const q = played();
    const right = liveOf(q).correct as string[];
    const records = [right, right.slice(0, 1)].map((answer) => ({ answer, isCorrect: false }));
    expect(tallyOf(q, records as never)).toEqual({
      answered: 2,
      right: 0,
      counts: { [right[0]]: 2, [right[1]]: 1, [right[2]]: 1 },
    });
  });

  it('goes to another tool with both its sides, its texts as HTML', () => {
    const { item } = questionAnswers(
      ID,
      content({
        options: content().options.map((o) => ({
          ...o,
          fields: { match: `**${o.fields!.match}**` },
        })),
      }),
    );
    const question = readPreset(item!, 'matching')!;
    const xml = exportItem({
      question,
      explanation: null,
      media: {},
      language: 'en',
      pictureSrc: () => null,
    })!;
    expect(qtiRuntime.validate(xml)).toMatchObject({ ok: true });
    expect(xml).toContain('normal-maximum="3"');
    expect(xml).toContain('<strong>Paris</strong>');
    expect(writePreset(question)).toBe(item);
  });
});
