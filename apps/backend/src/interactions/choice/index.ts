import type { ServerInteraction } from '../interaction';
import { choiceGuide } from './guide';
import { readChoice } from './import';
import { choicePreset } from './preset';

/** Options to pick, one or several. */
export const choice: ServerInteraction = {
  name: 'choice',
  preset: choicePreset,
  import: { read: readChoice },
  guide: choiceGuide,
};
