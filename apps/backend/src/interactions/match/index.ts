import type { ServerInteraction } from '../interaction';
import { matchGuide } from './guide';
import { readMatch } from './import';
import { matchPreset } from './preset';

/** Two lists whose items go in pairs. */
export const match: ServerInteraction = {
  name: 'match',
  preset: matchPreset,
  import: { read: readMatch },
  guide: matchGuide,
};
