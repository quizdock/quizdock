import {
  type MediaPosition,
  type SketchPart,
  SLIDE_LAYOUTS,
  type SlideBlock,
  type SlideLayout,
  type SlideLayoutId,
  type SlideLeafBlock,
} from '@quiz-dock/contracts';
import { blockId, leafEmpty } from './slide-blocks';

/**
 * The layouts of a slide are the contracts' registry's (SPECIFICATIONS-STEP-MODEL §5). Here, what
 * the editor does to a slide written with blocks: the media's own layouts (above, below, left,
 * right, behind, alone) only move its media block, or set where the media sits, left and right
 * beside all of the content.
 */
export { SLIDE_LAYOUTS, type SketchPart, type SlideLayout, type SlideLayoutId };

/** The Layouts' media placements, by the position each one sets. */
export const PLACE_LAYOUT = {
  top: 'mediaAbove',
  bottom: 'mediaBelow',
  left: 'mediaLeft',
  right: 'mediaRight',
  behind: 'mediaBehind',
  alone: 'mediaOnly',
} as const satisfies Record<MediaPosition, SlideLayoutId>;
export type PlaceLayoutId = (typeof PLACE_LAYOUT)[MediaPosition];

const media = (): SlideLeafBlock => ({ type: 'media', id: blockId() });

/** Whether a slide's blocks hold nothing yet: a layout may lay its own out. */
export function blocksEmpty(blocks: SlideBlock[]): boolean {
  return blocks.every((b) =>
    b.type === 'columns' ? b.columns.every((c) => c.every(leafEmpty)) : leafEmpty(b),
  );
}

/** The media block taken out of the blocks, wherever it was (a column's left as it is). */
function withoutMedia(blocks: SlideBlock[]): SlideBlock[] {
  return blocks.flatMap((b): SlideBlock[] => {
    if (b.type === 'media') return [];
    if (b.type !== 'columns') return [b];
    return [{ ...b, columns: b.columns.map((c) => c.filter((l) => l.type !== 'media')) }];
  });
}

/** What placing the media makes of a slide written with blocks: every other one kept, in order. */
export function placeMedia(
  id: PlaceLayoutId,
  blocks: SlideBlock[],
): { blocks: SlideBlock[]; mediaPosition: MediaPosition } {
  switch (id) {
    case 'mediaAbove':
      return { blocks: [media(), ...withoutMedia(blocks)], mediaPosition: 'bottom' };
    case 'mediaBelow':
      return { blocks: [...withoutMedia(blocks), media()], mediaPosition: 'bottom' };
    // Beside the whole content: no media block, the blocks untouched.
    case 'mediaLeft':
      return { blocks: withoutMedia(blocks), mediaPosition: 'left' };
    case 'mediaRight':
      return { blocks: withoutMedia(blocks), mediaPosition: 'right' };
    case 'mediaBehind':
      return { blocks, mediaPosition: 'behind' };
    case 'mediaOnly':
      return { blocks, mediaPosition: 'alone' };
  }
}
