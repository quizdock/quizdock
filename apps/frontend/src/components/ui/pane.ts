/**
 * The editor's columns as one family (the list, the preview with its timeline, the
 * fields): a card each, its head of one height, its rule under it, its title alike.
 */
export const PANE = 'bg-card rounded-xl border';
export const PANE_HEAD = 'flex h-11 shrink-0 items-center gap-2 border-b px-3';
export const PANE_TITLE = 'text-sm font-semibold';
/**
 * The step's two columns (preview and timeline, fields): the screen's height less the
 * page's bottom padding (`py-6`), so that scrolled to its end, the page shows them whole;
 * 12 px inside, top and bottom.
 */
export const PANE_COLUMN = 'h-[calc(100dvh-1.5rem)] py-3';
/**
 * The list's column: on the same line as theirs, as tall (its own body scrolls,
 * `PANE_BODY`), held while the page scrolls.
 */
export const PANE_TOP = 'lg:sticky lg:top-3 lg:mt-3 lg:h-[calc(100dvh-3rem)] lg:self-start';
/** A pane's body: what scrolls under its head, never the page. */
export const PANE_BODY = 'min-h-0 flex-1 overflow-y-auto overscroll-contain';
