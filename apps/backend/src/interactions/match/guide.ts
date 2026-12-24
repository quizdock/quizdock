import { capabilitiesOf, FIELD_TEXT_MAX, OPTIONS_MIN } from '@quiz-dock/contracts';
import { type InteractionGuide, opt } from '../interaction';

const MATCHING_MAX = capabilitiesOf('matching').maxOptions!;

export const matchGuide: InteractionGuide = {
  types: {
    matching: {
      rule: `two lists whose items go in pairs (countries and their capitals). ${OPTIONS_MIN} to ${MATCHING_MAX} options, one per pair: \`text\` is the item of the first list, \`fields.match\` the one of the second that goes with it. Every text differs from the others of its list. Write the pairs in the right order: QuizDock mixes the second list. With \`"scoring": "partial"\` each right pair counts, which is what the editor starts with.`,
      example: {
        prompt: 'Match each moon with its planet.',
        timeLimitS: 45,
        scoring: 'partial',
        options: [
          opt(0, 'Titan', { fields: { match: 'Saturn' } }),
          opt(1, 'Europa', { fields: { match: 'Jupiter' } }),
          opt(2, 'Phobos', { fields: { match: 'Mars' } }),
        ],
      },
    },
  },
  fields: `\`fields\` — matching questions only: \`{ "match": "…" }\`, Markdown, at most ${FIELD_TEXT_MAX} characters.`,
  check: `\`matching\`: every option has a \`text\` and a \`fields.match\`, none said twice in its list, ${MATCHING_MAX} options at most.`,
};
