import { useId, useRef, type KeyboardEvent, type ReactNode } from 'react';
import { cn } from '@/lib/utils';

export interface TabItem<T extends string> {
  id: T;
  label: ReactNode;
}

/**
 * Tabs over a panel, as the Quizzes space draws them: a line under them, the open
 * one underlined. Only the open tab's panel is shown, but every panel is laid out
 * in the same place: the panel is as tall as the tallest, so nothing under or around
 * the tabs moves from one to the next (`panelClassName` can cap it, the rest
 * scrolling). The arrow keys, Home and End move between the tabs (WAI-ARIA tabs
 * pattern, activated on focus); Tab goes on into the panel.
 */
export function Tabs<T extends string>({
  label,
  items,
  value,
  onChange,
  className,
  panelClassName,
  panel,
  autoFocus,
}: {
  /** What the tabs choose between, for assistive tech. */
  label: string;
  items: TabItem<T>[];
  value: T;
  onChange: (id: T) => void;
  className?: string;
  /** Around the panels, e.g. a height cap with its scroll. */
  panelClassName?: string;
  /** Each tab's panel. */
  panel: (id: T) => ReactNode;
  /** The open tab takes the focus as the modal around it opens (Modal's data-autofocus). */
  autoFocus?: boolean;
}) {
  const base = useId();
  const list = useRef<HTMLDivElement>(null);
  const tabId = (id: T) => `${base}-tab-${id}`;
  const panelId = `${base}-panel`;
  const move = (e: KeyboardEvent<HTMLDivElement>) => {
    const at = items.findIndex((i) => i.id === value);
    const to =
      e.key === 'ArrowRight'
        ? (at + 1) % items.length
        : e.key === 'ArrowLeft'
          ? (at - 1 + items.length) % items.length
          : e.key === 'Home'
            ? 0
            : e.key === 'End'
              ? items.length - 1
              : null;
    if (to === null) return;
    e.preventDefault();
    onChange(items[to].id);
    list.current?.querySelector<HTMLElement>(`#${CSS.escape(tabId(items[to].id))}`)?.focus();
  };
  return (
    <div className={cn('flex flex-col gap-3', className)}>
      <div
        ref={list}
        role="tablist"
        aria-label={label}
        className="flex flex-wrap border-b"
        onKeyDown={move}
      >
        {items.map((item) => {
          const open = item.id === value;
          return (
            <button
              key={item.id}
              id={tabId(item.id)}
              type="button"
              role="tab"
              aria-selected={open}
              aria-controls={open ? panelId : undefined}
              tabIndex={open ? 0 : -1}
              data-autofocus={autoFocus && open ? '' : undefined}
              onClick={() => onChange(item.id)}
              className={cn(
                '-mb-px flex items-center gap-1.5 border-b-2 px-3 py-2 text-sm',
                open
                  ? 'border-primary text-foreground font-medium'
                  : 'text-muted-foreground hover:text-foreground border-transparent',
              )}
            >
              {item.label}
            </button>
          );
        })}
      </div>
      <div className={cn('grid grid-cols-[minmax(0,1fr)]', panelClassName)}>
        {items.map((item) => {
          const open = item.id === value;
          return (
            // Stacked in one cell: the cell takes the tallest. The others are laid out
            // but invisible and inert: not seen, not focused, not read.
            <div
              key={item.id}
              id={open ? panelId : undefined}
              role={open ? 'tabpanel' : undefined}
              aria-labelledby={open ? tabId(item.id) : undefined}
              inert={!open}
              className={cn(
                'col-start-1 row-start-1 flex min-w-0 flex-col gap-3',
                !open && 'invisible',
              )}
            >
              {panel(item.id)}
            </div>
          );
        })}
      </div>
    </div>
  );
}
