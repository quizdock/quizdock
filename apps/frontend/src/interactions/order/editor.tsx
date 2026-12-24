import type { InteractionEditor } from '../editor';
import { optionsToSend } from '../editor-parts';
import { OptionRows } from '../option-rows';

/** Options to put in their right order. */
export const order: InteractionEditor = {
  payload: (v, caps, struck) => optionsToSend(v, caps, struck, true),
  Fields: (props) => <OptionRows {...props} ranked />,
};
