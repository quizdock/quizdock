import { Check, Minus, TriangleAlert, X } from 'lucide-react';
import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

const STATES = {
  /** Fine as it is. */
  ok: { Icon: Check, tone: 'text-success-text' },
  /** To know before going on. */
  warn: { Icon: TriangleAlert, tone: 'text-warning-text' },
  /** What stops it. */
  block: { Icon: X, tone: 'text-destructive' },
  /** Left aside, on purpose. */
  aside: { Icon: Minus, tone: 'text-muted-foreground' },
} as const;

/** One line of what a dialog checked: its state, what it is about, its details under it. */
export function CheckRow({
  state,
  label,
  children,
}: {
  state: keyof typeof STATES;
  label: string;
  children?: ReactNode;
}) {
  const { Icon, tone } = STATES[state];
  return (
    <li className="flex gap-2">
      <Icon className={cn('mt-0.5 size-4 shrink-0', tone)} aria-hidden />
      <div className="min-w-0">
        <span className={state === 'ok' ? undefined : 'font-medium'}>{label}</span>
        {children ? <div className="text-muted-foreground text-xs">{children}</div> : null}
      </div>
    </li>
  );
}
