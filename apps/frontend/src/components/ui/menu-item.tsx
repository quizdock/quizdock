import { Check } from 'lucide-react';
import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

/** One line of a `⋯` menu (a `Popover`); `destructive` for what cannot be undone. */
export function MenuItem({
  destructive,
  disabled,
  pressed,
  onClick,
  children,
}: {
  destructive?: boolean;
  disabled?: boolean;
  /** One of a choice: whether it is the current one, ticked. */
  pressed?: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      aria-pressed={pressed}
      onClick={onClick}
      className={cn(
        'hover:bg-accent flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm whitespace-nowrap disabled:pointer-events-none disabled:opacity-50',
        destructive && 'text-destructive',
      )}
    >
      {children}
      {pressed ? <Check className="text-primary ml-auto size-4" aria-hidden /> : null}
    </button>
  );
}

/** What separates the destructive line from the rest of a menu. */
export function MenuSeparator() {
  return <hr className="border-border my-1" />;
}
