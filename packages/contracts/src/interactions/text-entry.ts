import type { AnswerField, InteractionDescriptor } from '../steps/interactions';
import type { BuiltIn } from './interaction';

/** A typed answer, by what is typed. */
const TYPED: Record<string, Pick<InteractionDescriptor, 'missing'> & { field: AnswerField }> = {
  string: {
    field: 'acceptedAnswers',
    missing: (q) =>
      (q.acceptedAnswers ?? []).some((a) => a.text.trim())
        ? []
        : [{ code: 'question.accepted_answers.required', path: ['acceptedAnswers'] }],
  },
  float: {
    field: 'numeric',
    missing: (q) => [
      ...(q.numericValue == null
        ? [{ code: 'question.numeric.value_required', path: ['numericValue'] }]
        : []),
      ...(q.numericTolerance == null
        ? [{ code: 'question.numeric.tolerance_required', path: ['numericTolerance'] }]
        : []),
    ],
  },
};

/** A typed answer: a text among those accepted, or a number. */
export const textEntry: BuiltIn = {
  interaction: {
    name: 'textEntry',
    fields: ({ baseType }) => {
      const typed = TYPED[baseType ?? ''];
      return typed ? [typed.field] : [];
    },
    missing: (q, caps) => TYPED[caps.baseType ?? '']?.missing?.(q, caps) ?? [],
  },
  types: [
    {
      name: 'text_input',
      baseType: 'string',
      graded: true,
      scorings: [{ scoring: 'lenient' }],
      defaults: { timeLimitS: 30 },
    },
    {
      name: 'numeric',
      baseType: 'float',
      graded: true,
      scorings: [{ scoring: 'closest' }],
      defaults: { timeLimitS: 20 },
    },
  ],
};
