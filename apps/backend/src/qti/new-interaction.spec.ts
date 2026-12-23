import {
  capabilitiesOf,
  interactions,
  questionIssues,
  scoringsOf,
  stepTypes,
} from '@quiz-dock/contracts';
import { liveOf } from '../game/live-question';
import type { SnapshotQuestion } from '../game/game.types';
import type { QuestionContent } from '../questions/dto/question-content.schema';
import { questionAnswers } from '../questions/question-data';
import { readPreset, registerPreset } from './preset-item';
import { qtiRuntime } from './qti-runtime';

/**
 * What a new interaction costs (SPECIFICATIONS-ANSWER-MODEL §8 quater): its entry in each
 * registry, and nothing else. A cursor on a scale, declared here alone, goes from a
 * question's fields to its stored item, and to the game's grading.
 */
describe('an interaction no file knows', () => {
  const TYPE = 'test_slider';

  beforeAll(() => {
    interactions.register({
      id: 'test.slider',
      name: 'slider',
      fields: () => ['numeric'],
      missing: (q) =>
        q.numericValue == null
          ? [{ code: 'question.numeric.value_required', path: ['numericValue'] }]
          : [],
    });
    stepTypes.register({
      id: `test.${TYPE}`,
      name: TYPE,
      step: 'question',
      interaction: 'slider',
      baseType: 'float',
      graded: true,
      scorings: [],
      defaults: { timeLimitS: 20, icon: 'hash' },
    });
    registerPreset('slider', {
      write: (q) =>
        `<qti-assessment-item xmlns="http://www.imsglobal.org/xsd/imsqtiasi_v3p0" identifier="Q_${q.id}" title="t" adaptive="false" time-dependent="false"><qti-response-declaration identifier="RESPONSE" cardinality="single" base-type="float"><qti-correct-response><qti-value>${q.numericValue}</qti-value></qti-correct-response></qti-response-declaration><qti-outcome-declaration identifier="SCORE" cardinality="single" base-type="float"/><qti-item-body><qti-slider-interaction response-identifier="RESPONSE" lower-bound="0" upper-bound="100"><qti-prompt>${q.prompt}</qti-prompt></qti-slider-interaction></qti-item-body><qti-response-processing template="https://purl.imsglobal.org/spec/qti/v3p0/rptemplates/match_correct.xml"/></qti-assessment-item>`,
      read: ({ body, correct }) => ({
        prompt: body?.children[0]?.children[0]?.text ?? '',
        numericValue: Number(correct[0]),
      }),
    });
  });

  const question = (numericValue?: number) =>
    ({
      type: TYPE,
      prompt: 'How full?',
      scoring: 'standard',
      pointsMode: 'standard',
      multiSelect: false,
      numericValue,
      options: [],
      acceptedAnswers: [],
    }) as unknown as QuestionContent;

  it('says its fields and what it misses', () => {
    expect([...capabilitiesOf(TYPE).fields]).toEqual(['numeric']);
    expect(scoringsOf(TYPE)).toEqual([]);
    expect(questionIssues(question())).toEqual([
      { code: 'question.numeric.value_required', path: ['numericValue'] },
    ]);
    expect(questionIssues(question(40))).toEqual([]);
  });

  it('is stored as its item, read back, played and graded', () => {
    const { item } = questionAnswers('01AAAAAAAAAAAAAAAAAAAAAAAA', question(40));
    expect(qtiRuntime.validate(item!)).toMatchObject({ ok: true });
    expect(readPreset(item!, TYPE)).toMatchObject({ prompt: 'How full?', numericValue: 40 });
    const played = {
      item,
      options: [],
      acceptedAnswersNormalized: [],
    } as unknown as SnapshotQuestion;
    expect(liveOf(played)).toMatchObject({
      interaction: { kind: 'slider', baseType: 'float', graded: true },
      correct: [40],
    });
    expect(qtiRuntime.score(item!, { RESPONSE: 40 }).credit).toBe(1);
    expect(qtiRuntime.score(item!, { RESPONSE: 41 }).credit).toBe(0);
  });

  it('is said once in each registry', () => {
    expect(() => registerPreset('slider', { write: () => null, read: () => ({}) })).toThrow(
      /already has a preset/,
    );
  });
});
