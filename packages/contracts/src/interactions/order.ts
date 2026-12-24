import type { BuiltIn } from './interaction';

/** Options to put in their right order. */
export const order: BuiltIn = {
  interaction: {
    name: 'order',
    fields: () => ['options', 'correctOrderIndex'],
    // Positions are chosen by swapping them: always a permutation of 0..n-1.
    refused: ({ options }) => {
      const places = options.map((o) => o.correctOrderIndex).sort((a, b) => (a ?? -1) - (b ?? -1));
      return places.every((place, i) => place === i)
        ? []
        : [{ code: 'question.ordering.positions', path: ['options'] }];
    },
  },
  types: [
    {
      name: 'ordering',
      graded: true,
      options: { media: false, severalRight: 'never' },
      scorings: [{ scoring: 'partial' }],
      defaults: { timeLimitS: 20 },
    },
  ],
};
