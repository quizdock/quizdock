import { type RefObject, useLayoutEffect, useState } from 'react';

/** What a page keeps free under its content (its padding), in px. */
const GUTTER = 24;

/**
 * The height left in the window from the top of an element to the bottom, in px, whatever
 * stands above it: what the element may take without the page having to scroll for it.
 * Null until it is measured. `around` is what else the window shows (px) when it is known
 * beforehand: an element centred in the window has no top of its own to measure from.
 */
export function useRoomBelow(ref: RefObject<HTMLElement | null>, around?: number): number | null {
  const [room, setRoom] = useState<number | null>(null);
  useLayoutEffect(() => {
    const measure = () => {
      if (!ref.current) return;
      const top = ref.current.getBoundingClientRect().top + window.scrollY;
      setRoom(Math.floor(window.innerHeight - (around ?? top + GUTTER)));
    };
    measure();
    window.addEventListener('resize', measure);
    // What stands above it changes too: a title that wraps, a button that becomes two.
    const seen = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(measure);
    seen?.observe(document.body);
    return () => {
      window.removeEventListener('resize', measure);
      seen?.disconnect();
    };
  }, [ref, around]);
  return room;
}
