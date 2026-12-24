import type { ServerInteraction } from '../interaction';
import { textEntryGuide } from './guide';
import { readTextEntry } from './import';
import { textEntryPreset } from './preset';

/** A typed answer: a text, or a number. */
export const textEntry: ServerInteraction = {
  name: 'textEntry',
  preset: textEntryPreset,
  import: { read: readTextEntry, gap: true },
  guide: textEntryGuide,
};
