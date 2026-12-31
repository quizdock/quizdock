/**
 * Where a picture filling its frame is cropped around: nine places, row by row. Each is
 * also the CSS `object-position` it stands for.
 */
export const MEDIA_FOCI = [
  'top left',
  'top',
  'top right',
  'left',
  'center',
  'right',
  'bottom left',
  'bottom',
  'bottom right',
] as const;
export type MediaFocus = (typeof MEDIA_FOCI)[number];

/** The five a release before the corners reads: what an export says to it. */
export const EDGE_FOCI = ['center', 'top', 'bottom', 'left', 'right'] as const;
export type EdgeFocus = (typeof EDGE_FOCI)[number];

const isEdge = (focus: MediaFocus): focus is EdgeFocus =>
  (EDGE_FOCI as readonly string[]).includes(focus);

/** The nearest of the five: a corner keeps its row. */
export function edgeOf(focus: MediaFocus): EdgeFocus {
  if (isEdge(focus)) return focus;
  return focus.startsWith('top') ? 'top' : 'bottom';
}
