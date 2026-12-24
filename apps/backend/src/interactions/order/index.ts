import type { ServerInteraction } from '../interaction';
import { orderGuide } from './guide';
import { readOrder } from './import';
import { orderPreset } from './preset';

/** Options to put in their right order. */
export const order: ServerInteraction = {
  name: 'order',
  preset: orderPreset,
  import: { read: readOrder },
  guide: orderGuide,
};
