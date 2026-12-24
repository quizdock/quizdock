import {
  capabilitiesOf,
  questionContentSchema,
  questionIssues,
  scoringsOf,
} from '@quiz-dock/contracts';
import type { SnapshotQuestion } from '../game/game.types';
import { liveOf } from '../game/live-question';
import { questionAnswers } from '../questions/question-data';
import { serverInteraction, registerServerInteraction } from '../interactions';
import { importItem } from './item-import';
import { readPreset } from './preset-item';
import { qtiRuntime } from './qti-runtime';
import { registerSlider, SLIDER } from './testing/slider';

/**
 * What a new interaction costs (SPECIFICATIONS-ANSWER-MODEL §8 septies): one entry in the
 * contracts and one on the server, its own fields declared there, and nothing else. A cursor on a scale, declared
 * for the tests alone, goes from a question's fields to its stored item, and to the game's
 * grading. `new-interaction.db.spec.ts` takes it through the database and the files.
 */
describe('an interaction no file knows', () => {
  beforeAll(registerSlider);

  const question = (over: Record<string, unknown> = {}) =>
    questionContentSchema.parse({
      type: SLIDER,
      prompt: 'How full?',
      numericValue: 40,
      fields: { lower: 10, upper: 100, unit: ' % ' },
      ...over,
    });
  const refused = (over: Record<string, unknown>) => {
    try {
      question(over);
      return [];
    } catch (error) {
      const { issues } = error as { issues: { message: string; path: unknown[] }[] };
      return issues.map((i) => [i.message, ...i.path].join(' '));
    }
  };

  it('says its fields and what it misses', () => {
    expect([...capabilitiesOf(SLIDER).fields]).toEqual(['numeric']);
    expect(capabilitiesOf(SLIDER).own.map((f) => f.name)).toEqual(['lower', 'upper', 'unit']);
    expect(scoringsOf(SLIDER)).toEqual([]);
    expect(questionIssues(question())).toEqual([]);
    expect(questionIssues(question({ numericValue: undefined, fields: { upper: 5 } }))).toEqual([
      { code: 'question.numeric.value_required', path: ['numericValue'] },
      { code: 'test.bound', path: ['fields', 'lower'] },
    ]);
  });

  it('refuses a field it does not declare, or a value it does not take', () => {
    expect(refused({ fields: { lower: 0, step: 5 } })).toEqual([
      'question.field.not_allowed fields step',
    ]);
    expect(refused({ fields: { lower: 'zero' } })).toEqual(['question.field.invalid fields lower']);
    expect(refused({ fields: { upper: 1001 } })).toEqual(['question.field.invalid fields upper']);
    expect(refused({ fields: { unit: 'x'.repeat(21) } })).toEqual([
      'question.field.invalid fields unit',
    ]);
    // Another type has none of them, on the question or on its options.
    expect(refused({ type: 'numeric' })).toEqual([
      'question.field.not_allowed fields lower',
      'question.field.not_allowed fields upper',
      'question.field.not_allowed fields unit',
    ]);
    // One left empty says nothing.
    expect(refused({ type: 'numeric', fields: { unit: ' ' } })).toEqual([]);
  });

  it('is stored as its item, read back, played and graded', () => {
    const { item } = questionAnswers('01AAAAAAAAAAAAAAAAAAAAAAAA', question());
    expect(qtiRuntime.validate(item!)).toMatchObject({ ok: true });
    expect(readPreset(item!, SLIDER)).toMatchObject({
      prompt: 'How full?',
      numericValue: 40,
      fields: { lower: 10, upper: 100, unit: '%' },
    });
    const played = {
      item,
      options: [],
      acceptedAnswersNormalized: [],
    } as unknown as SnapshotQuestion;
    // Its screens are told its bounds, and nothing of its key.
    const { interaction, correct } = liveOf(played);
    expect(interaction).toMatchObject({
      kind: 'slider',
      baseType: 'float',
      graded: true,
      settings: { 'lower-bound': '10', 'upper-bound': '100', 'data-unit': '%' },
    });
    expect(JSON.stringify(interaction)).not.toContain('40');
    expect(correct).toEqual([40]);
    expect(qtiRuntime.score(item!, { RESPONSE: 40 }).credit).toBe(1);
    expect(qtiRuntime.score(item!, { RESPONSE: 41 }).credit).toBe(0);
  });

  it('is read from another tool’s item', () => {
    const { item } = questionAnswers('01AAAAAAAAAAAAAAAAAAAAAAAA', question());
    const read = importItem(item!);
    expect(read).toMatchObject({
      imported: {
        question: {
          type: SLIDER,
          prompt: 'How full?',
          numericValue: 40,
          fields: { lower: 10, upper: 100 },
        },
        changes: [],
      },
    });
  });

  it('is said once', () => {
    expect(() => registerServerInteraction(serverInteraction('slider')!)).toThrow(
      /already registered/,
    );
  });
});
