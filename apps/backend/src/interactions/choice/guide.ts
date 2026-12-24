import { OPTIONS_MAX, OPTIONS_MIN } from '@quiz-dock/contracts';
import { type InteractionGuide, opt } from '../interaction';

export const choiceGuide: InteractionGuide = {
  types: {
    single_choice: {
      rule: `one correct answer. ${OPTIONS_MIN} to ${OPTIONS_MAX} options, exactly one with \`"isCorrect": true\`.`,
      example: {
        prompt: 'Which planet is the largest?',
        timeLimitS: 20,
        options: [
          opt(0, 'Mars'),
          opt(1, 'Jupiter', { isCorrect: true }),
          opt(2, 'Venus'),
          opt(3, 'Mercury'),
        ],
      },
    },
    multiple_choice: {
      rule: `several correct answers. ${OPTIONS_MIN} to ${OPTIONS_MAX} options, at least one with \`"isCorrect": true\`.`,
      example: {
        prompt: 'Which of these are gas giants?',
        timeLimitS: 30,
        options: [
          opt(0, 'Jupiter', { isCorrect: true }),
          opt(1, 'Earth'),
          opt(2, 'Saturn', { isCorrect: true }),
        ],
      },
    },
    true_false: {
      rule: `true or false. Exactly 2 options, "True" then "False" written in the quiz's language, exactly one with \`"isCorrect": true\`.`,
      example: {
        prompt: 'The Sun is a star.',
        timeLimitS: 10,
        answerExplanation: 'A yellow dwarf, about 4.6 billion years old.',
        options: [opt(0, 'True', { isCorrect: true }), opt(1, 'False')],
      },
    },
    poll: {
      rule: `a survey, no correct answer and no points. ${OPTIONS_MIN} to ${OPTIONS_MAX} options, none with \`isCorrect\`.`,
      example: {
        prompt: 'Which planet would you visit?',
        options: [opt(0, 'Mars'), opt(1, 'Saturn'), opt(2, 'Neptune')],
      },
    },
  },
  check: `\`single_choice\` and \`true_false\`: exactly one \`"isCorrect": true\`; \`multiple_choice\`: at least one; \`poll\`: none.`,
};
