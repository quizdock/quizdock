import type { BuiltIn } from './interaction';

/** Options to pick, one or several: a question with its right ones, or a poll. */
export const choice: BuiltIn = {
  interaction: {
    name: 'choice',
    fields: ({ graded }) => (graded ? ['options', 'isCorrect'] : ['options']),
    // Its right answers: one, or some when several may be right.
    missing: (q, caps) => {
      if (!caps.graded) return [];
      const right = (q.options ?? []).filter((o) => o.isCorrect).length;
      if (caps.severalRight) {
        return right < 1 ? [{ code: 'question.options.some_correct', path: ['options'] }] : [];
      }
      return right !== 1 ? [{ code: 'question.options.one_correct', path: ['options'] }] : [];
    },
  },
  types: [
    {
      name: 'single_choice',
      graded: true,
      options: { media: false, severalRight: 'never' },
      scorings: [],
      defaults: { timeLimitS: 20 },
    },
    {
      name: 'multiple_choice',
      graded: true,
      options: { media: false, severalRight: 'always' },
      scorings: [{ scoring: 'partial', needs: 'severalRight' }],
      defaults: { timeLimitS: 20 },
    },
    {
      name: 'true_false',
      graded: true,
      options: { media: false, fixed: 2, severalRight: 'never' },
      scorings: [],
      defaults: { timeLimitS: 10 },
    },
    {
      name: 'poll',
      graded: false,
      options: { media: false, severalRight: 'never' },
      scorings: [],
      defaults: { timeLimitS: 20 },
    },
    {
      name: 'image_choice',
      graded: true,
      options: { media: true, severalRight: 'configurable' },
      scorings: [{ scoring: 'partial', needs: 'severalRight' }],
      defaults: { timeLimitS: 20 },
    },
  ],
};
