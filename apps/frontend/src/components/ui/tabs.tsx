import { useId, useRef, type KeyboardEvent, type ReactNode } from 'react';
import { cn } from '@/lib/utils';

export interface TabItem<T extends string> {
  id: T;
  label: ReactNode;
}

/**
 * Tabs over a panel, as the Quizzes space draws them: a line under them, the open
 * one underlined. Only the open tab's panel is shown. The arrow keys, Home and End
 * move between the tabs (WAI-ARIA tabs pattern, activated on focus); Tab goes on
 * into the panel.
 */
export function Tabs<T extends string>({
  label,
  items,
  value,
  onChange,
  className,
  children,
}: {
  /** What the tabs choose between, for assistive tech. */
  label: string;
  items: TabItem<T>[];
  value: T;
  onChange: (id: T) => void;
  className?: string;
  /** The open tab's panel. */
  children: ReactNode;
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
      <div
        id={panelId}
        role="tabpanel"
        aria-labelledby={tabId(value)}
        className="flex flex-col gap-3"
      >
        {children}
      </div>
    </div>
  );
}
