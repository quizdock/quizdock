import { type CSSProperties, type ReactNode, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { cn } from '@/lib/utils';

/** Room kept between the bubble and the window's edges (px). */
const EDGE = 8;

/**
 * Infobulle légère (sans dépendance Radix), pensée pour de courts libellés d'action.
 * Comportement soigné :
 * - apparition au survol après un court délai (anti-clignotement) ;
 * - apparition au focus **clavier uniquement** (`:focus-visible`), pas au clic ;
 * - disparition au `pointerdown` → ne reste pas « collée » après un clic ;
 * - fondu d'opacité.
 * The bubble exists only while open, fixed on the page's root and kept inside the
 * window: a closed one near an edge never widens the page (no stray horizontal scroll).
 */
export function Tooltip({
  label,
  children,
  side = 'top',
  className,
  style,
}: {
  label: string;
  children: ReactNode;
  side?: 'top' | 'bottom';
  className?: string;
  /** Placement of the wrapper, for a tooltip on an element laid out absolutely. */
  style?: CSSProperties;
}) {
  const [open, setOpen] = useState(false);
  const [place, setPlace] = useState<{ left: number; top: number } | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const anchor = useRef<HTMLSpanElement>(null);
  const bubble = useRef<HTMLSpanElement>(null);

  const clear = () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
  };
  const show = () => {
    clear();
    timer.current = setTimeout(() => setOpen(true), 300);
  };
  const hide = () => {
    clear();
    setOpen(false);
    setPlace(null);
  };

  // Centred on its element, above or below it, then moved back inside the window.
  useLayoutEffect(() => {
    if (!open || !anchor.current || !bubble.current) return;
    const a = anchor.current.getBoundingClientRect();
    const b = bubble.current.getBoundingClientRect();
    const max = document.documentElement.clientWidth - EDGE - b.width;
    const left = Math.max(EDGE, Math.min(a.left + a.width / 2 - b.width / 2, max));
    let top = side === 'top' ? a.top - 6 - b.height : a.bottom + 6;
    if (top < EDGE) top = a.bottom + 6;
    setPlace({ left, top });
  }, [open, side, label]);

  return (
    <span
      ref={anchor}
      className={cn('relative inline-flex', className)}
      style={style}
      onMouseEnter={show}
      onMouseLeave={hide}
      onPointerDown={hide}
      onFocusCapture={(e) => {
        // Au focus clavier seulement (un clic ne déclenche pas :focus-visible).
        if ((e.target as HTMLElement).matches?.(':focus-visible')) setOpen(true);
      }}
      onBlurCapture={hide}
    >
      {children}
      {open
        ? createPortal(
            <span
              ref={bubble}
              role="tooltip"
              className={cn(
                'bg-foreground text-background pointer-events-none fixed top-0 left-0 z-[100] w-max max-w-[15rem] rounded-md px-2 py-1 text-center text-xs font-medium shadow-md transition-opacity duration-150',
                place ? 'opacity-100' : 'opacity-0',
              )}
              style={place ?? undefined}
            >
              {label}
            </span>,
            document.body,
          )
        : null}
    </span>
  );
}
