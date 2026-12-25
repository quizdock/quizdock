import {
  interactions,
  QUESTION_TYPES,
  questionContentSchema,
  type QuestionTypeName,
  stepTypes,
} from '@quiz-dock/contracts';
import { questionBundleSchema } from '../../quizzes/portable/quiz-bundle.schema';
import { registerServerInteraction } from '../../interactions';
import { correctOf, creditsOf, empty } from '../item-reader';

/** A cursor on a scale, declared for the tests alone: no other file knows it, nor its bounds. */
export const SLIDER = 'test_slider';

/** Its two entries on this side, the contracts' and the server's, as a plugin's would be. */
export function registerSlider(): void {
  interactions.register({
    id: 'test.slider',
    name: 'slider',
    fields: () => ['numeric'],
    own: [
      { name: 'lower', on: 'question', kind: 'number' },
      { name: 'upper', on: 'question', kind: 'number', max: 1000 },
      { name: 'unit', on: 'question', kind: 'text', max: 20 },
    ],
    missing: (q) => [
      ...(q.numericValue == null
        ? [{ code: 'question.numeric.value_required', path: ['numericValue'] }]
        : []),
      ...['lower', 'upper'].flatMap((name) =>
        q.fields?.[name] == null ? [{ code: 'test.bound', path: ['fields', name] }] : [],
      ),
    ],
  });
  stepTypes.register({
    id: `test.${SLIDER}`,
    name: SLIDER,
    step: 'question',
    interaction: 'slider',
    baseType: 'float',
    graded: true,
    scorings: [],
    defaults: { timeLimitS: 20 },
  });
  registerServerInteraction({
    name: 'slider',
    preset: {
      write: ({ id, prompt, numericValue, fields: { lower, upper, unit } }) => {
        const bound = (name: string, value: unknown) =>
          value === undefined ? '' : ` ${name}="${String(value)}"`;
        return `<qti-assessment-item xmlns="http://www.imsglobal.org/xsd/imsqtiasi_v3p0" identifier="Q_${id}" title="t" adaptive="false" time-dependent="false"><qti-response-declaration identifier="RESPONSE" cardinality="single" base-type="float">${numericValue === null ? '' : `<qti-correct-response><qti-value>${numericValue}</qti-value></qti-correct-response>`}</qti-response-declaration><qti-outcome-declaration identifier="SCORE" cardinality="single" base-type="float"/><qti-item-body><qti-slider-interaction response-identifier="RESPONSE"${bound('lower-bound', lower)}${bound('upper-bound', upper)}${bound('data-unit', unit)}><qti-prompt>${prompt}</qti-prompt></qti-slider-interaction></qti-item-body><qti-response-processing template="https://purl.imsglobal.org/spec/qti/v3p0/rptemplates/match_correct.xml"/></qti-assessment-item>`;
      },
      read: ({ body, correct }) => {
        const slider = body?.children[0];
        const said = slider?.attributes ?? {};
        return {
          prompt: slider?.children[0]?.text ?? '',
          numericValue: correct.length > 0 ? Number(correct[0]) : null,
          fields: {
            ...(said['lower-bound'] ? { lower: Number(said['lower-bound']) } : {}),
            ...(said['upper-bound'] ? { upper: Number(said['upper-bound']) } : {}),
            ...(said['data-unit'] ? { unit: said['data-unit'] } : {}),
          },
        };
      },
    },
    // Another tool's slider: its bounds are its element's, one right value or none.
    import: {
      attributes: ['lower-bound', 'upper-bound'],
      read: (item) => {
        const { 'lower-bound': lower, 'upper-bound': upper } = item.interaction.attributes;
        const target = Number(correctOf(item)[0]);
        return {
          question: {
            ...empty(SLIDER as QuestionTypeName),
            numericValue: target,
            fields: { lower: Number(lower), upper: Number(upper) },
          },
          changes: creditsOf(item, [target]) ? [] : [{ code: 'grading' }],
        };
      },
    },
  });
  // The list of types is closed until plugins are loaded: widened here, for the tests alone.
  (QUESTION_TYPES as unknown as string[]).push(SLIDER);
  for (const { shape } of [questionContentSchema, questionBundleSchema]) {
    (shape.type._zod.values as Set<string>).add(SLIDER);
  }
}
