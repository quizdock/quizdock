import { cn } from '@/lib/utils';

/** Two diagonals, corner to corner, whatever the tile's shape. */
const CROSS_LINE = (to: string) =>
  `linear-gradient(to ${to}, transparent calc(50% - 0.06em), currentColor calc(50% - 0.06em), currentColor calc(50% + 0.06em), transparent calc(50% + 0.06em))`;

/**
 * An answer struck by the 50:50 (SPECIFICATIONS-HINTS): crossed out from corner to corner,
 * over a tile turned grey. Its parent is positioned.
 */
export function StruckCross({ className }: { className?: string }) {
  return (
    <span
      aria-hidden
      className={cn('pointer-events-none absolute inset-0 rounded-[inherit] opacity-60', className)}
      style={{ background: `${CROSS_LINE('top right')}, ${CROSS_LINE('bottom right')}` }}
    />
  );
}
