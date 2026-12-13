import {
  layoutBlocks,
  layoutMediaPosition,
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
 * Ready-made slide layouts (SPECIFICATIONS-SLIDE-LAYOUTS): a starting point, nothing
 * stored. A layout lays its blocks out on an empty slide; the media's own (above,
 * below, left, right, behind, alone) only move the media block or set where the media
 * sits, so that they apply to a slide already written too: the media block places it
 * within the content, left and right beside all of it. Their list is the layouts'
 * registry's (SPECIFICATIONS-STEP-MODEL §5).
 */
export { SLIDE_LAYOUTS, type SketchPart, type SlideLayout, type SlideLayoutId };

/** Texts a layout writes in (`welcome`, `quote`), in the editor's language. */
export interface LayoutTexts {
  welcomeTitle: string;
  welcomeText: string;
}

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

/** A layout's blocks, as the editor writes in them: each under an id of its own. */
function fresh(blocks: SlideBlock[]): SlideBlock[] {
  return blocks.map((b) =>
    b.type === 'columns'
      ? {
          ...b,
          id: blockId(),
          columns: b.columns.map((c) => c.map((l) => ({ ...l, id: blockId() }))),
        }
      : { ...b, id: blockId() },
  );
}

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

/**
 * What a layout makes of a slide: its blocks and where its media sits. The ones that
 * lay blocks out replace an empty slide's; the media's own keep every block, in order.
 */
export function applyLayout(
  id: SlideLayoutId,
  blocks: SlideBlock[],
  texts: LayoutTexts,
): { blocks: SlideBlock[]; mediaPosition: MediaPosition } {
  // Those that arrange the content: every place of theirs, to be written in.
  const zones = id === 'welcome' ? { title: texts.welcomeTitle, text: texts.welcomeText } : {};
  const laid = layoutBlocks(id, zones, { placeholders: true });
  if (laid) return { blocks: fresh(laid), mediaPosition: layoutMediaPosition(id) };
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
    default:
      return { blocks, mediaPosition: layoutMediaPosition(id) };
  }
}
