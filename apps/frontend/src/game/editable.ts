/**
 * What a part of a step's screen is written by: its prompt, an answer (by its id), the
 * answer typed on the phones, its background (the screen itself, where nothing more
 * precise is), its media, its explanation, its hint, its 50:50, its timer, a slide's block
 * (by its id). The screens mark those parts; only
 * the editor's preview listens, a click there going to the field that writes it. In a
 * real game the mark does nothing.
 */
export type EditTarget =
  | 'prompt'
  | 'background'
  | 'media'
  | 'explanation'
  | 'hint'
  | 'fifty'
  | 'time'
  | 'answer'
  | `option:${string}`
  | `block:${string}`;

/** The attribute that marks a part of a screen with what writes it. */
export const EDIT_ATTRIBUTE = 'data-edit';

/** Marks a part of a screen: spread on its element. */
export function editable(target: EditTarget): { [EDIT_ATTRIBUTE]: EditTarget } {
  return { [EDIT_ATTRIBUTE]: target };
}

/** The part a click landed in, inside `root`, or null. */
export function editTargetAt(target: EventTarget | null, root: Element): EditTarget | null {
  if (!(target instanceof Element)) return null;
  const marked = target.closest(`[${EDIT_ATTRIBUTE}]`);
  if (!marked || !root.contains(marked)) return null;
  return marked.getAttribute(EDIT_ATTRIBUTE) as EditTarget;
}
