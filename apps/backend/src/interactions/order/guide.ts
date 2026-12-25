import { OPTIONS_MAX, OPTIONS_MIN } from '@quiz-dock/contracts';
import { type InteractionGuide, opt } from '../interaction';

export const orderGuide: InteractionGuide = {
  types: {
    ordering: {
      rule: `answers to put in order (a puzzle). ${OPTIONS_MIN} to ${OPTIONS_MAX} options, in any display order, each with \`correctOrderIndex\`: its place in the right order, counted from 0, each place used once.`,
      example: {
        prompt: 'Put these planets in order, closest to the Sun first.',
        timeLimitS: 60,
        options: [
          opt(0, 'Earth', { correctOrderIndex: 2 }),
          opt(1, 'Mercury', { correctOrderIndex: 0 }),
          opt(2, 'Venus', { correctOrderIndex: 1 }),
        ],
      },
    },
  },
  check: `\`ordering\`: the \`correctOrderIndex\` values are 0 to n-1, each once.`,
};
