import type { InteractionGuide } from '../interaction';

export const textEntryGuide: InteractionGuide = {
  types: {
    text_input: {
      rule: 'the player types the answer. No `options`; `acceptedAnswers` lists the accepted spellings (case and accents are ignored when comparing).',
      example: {
        prompt: 'What is the name of our galaxy?',
        pointsMode: 'double',
        acceptedAnswers: ['Milky Way', 'The Milky Way'],
      },
    },
    numeric: {
      rule: 'the answer is a number (a slider, a year, a count). No `options`; `numericValue` is the right number, `numericTolerance` the margin accepted on either side (0 = exact).',
      example: {
        prompt: 'In which year did a human first walk on the Moon?',
        numericValue: 1969,
        numericTolerance: 0,
      },
    },
  },
  check: `\`text_input\` has \`acceptedAnswers\` and no options; \`numeric\` has \`numericValue\` and \`numericTolerance\`, and no options.`,
};
