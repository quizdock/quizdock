import type { ReactNode } from 'react';
import type { ListView } from '@/lib/use-stored-view';
import { cn } from '@/lib/utils';

/** The columns of every grid of cards. */
export const GRID = 'grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4';

/** The title's link of a `ListCard`: it covers the whole card, one target. */
export const cardLink =
  "min-w-0 truncate font-semibold after:absolute after:inset-0 after:content-['']";

/** The items of a list, `ListCard`s, as lines or as a grid. */
export function ListItems({ view, children }: { view: ListView; children: ReactNode }) {
  return <ul className={view === 'grid' ? GRID : 'flex flex-col gap-2'}>{children}</ul>;
}

/**
 * An item of a list (UI system §3): a card of the grid, or a line. The whole of it hovers and opens
 * the item, through its title's link; its actions, above that link, stay their own buttons.
 */
export function ListCard({
  view,
  picture,
  mark,
  title,
  badge,
  description,
  facts,
  actions,
}: {
  view: ListView;
  /** Sized by the class it is given. */
  picture: (className: string) => ReactNode;
  /** Before the title: a lock on what is read-only. */
  mark?: ReactNode;
  /** A link, with `cardLink`. */
  title: ReactNode;
  /** Where it stands: its status. */
  badge?: ReactNode;
  /** On a card only: a line has no room for it. */
  description?: string | null;
  facts: ReactNode;
  /** A `ListActions`. */
  actions: ReactNode;
}) {
  const item = 'hover:bg-accent/60 @container relative flex flex-col rounded-lg border';
  return view === 'grid' ? (
    <li className={cn(item, 'overflow-hidden transition-colors')}>
      {picture('')}
      <span className="flex flex-1 flex-col gap-2 p-4">
        <span className="flex items-start justify-between gap-2">
          <span className="flex min-w-0 items-center gap-1.5">
            {mark}
            {title}
          </span>
          {badge}
        </span>
        {description ? (
          <span className="text-muted-foreground line-clamp-2 text-sm">{description}</span>
        ) : null}
        <span className="mt-auto pt-1">{facts}</span>
      </span>
      <span className="flex justify-end border-t p-3">{actions}</span>
    </li>
  ) : (
    <li className={cn(item, 'gap-3 p-3 transition-colors sm:flex-row sm:items-center sm:gap-4')}>
      {/* As the grid shows it, small. */}
      {picture('hidden w-32 shrink-0 overflow-hidden rounded-md border sm:block')}
      {/* A long title is cut short: it never pushes the actions out. */}
      <span className="flex min-w-0 flex-1 flex-col gap-1">
        <span className="flex min-w-0 items-center gap-2">
          {mark}
          {title}
          {badge}
        </span>
        {facts}
      </span>
      {actions}
    </li>
  );
}
