import { textField } from '../steps/fields';
import type { BuiltIn } from './interaction';

/** The options whose text on one side is another's too: nothing tells them apart. */
const repeated = (texts: readonly string[]) =>
  texts.flatMap((text, i) => (text && texts.indexOf(text) !== i ? [i] : []));

/** Two lists whose items go in pairs, one option per pair. */
export const match: BuiltIn = {
  interaction: {
    name: 'match',
    fields: () => ['options'],
    // The option's text on one side, the one it goes with on the other.
    own: [{ name: 'match', on: 'option', kind: 'text' }],
    // Both sides of every pair, each side telling its pairs apart: two the same, and a right
    // answer would be marked wrong.
    missing: ({ options = [] }) =>
      [
        { side: ['text'], texts: options.map((o) => o.text?.trim() ?? '') },
        {
          side: ['fields', 'match'],
          texts: options.map((o) => textField(o.fields, 'match').trim()),
        },
      ].flatMap(({ side, texts }) => {
        const issue = (code: string) => (i: number) => ({ code, path: ['options', i, ...side] });
        return [
          ...texts.flatMap((text, i) => (text ? [] : [i])).map(issue('question.match.required')),
          ...repeated(texts).map(issue('question.match.repeated')),
        ];
      }),
  },
  types: [
    {
      name: 'matching',
      baseType: 'directedPair',
      graded: true,
      // One option per pair. Six pairs are what two columns hold on a phone.
      options: { media: false, max: 6, severalRight: 'never' },
      scorings: [{ scoring: 'partial' }],
      // A wrong pair always brings a second one: all or nothing would be harsh.
      defaults: { timeLimitS: 45, scoring: 'partial' },
    },
  ],
};
