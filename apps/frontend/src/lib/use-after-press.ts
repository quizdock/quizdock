import { useCallback, useRef } from 'react';

/**
 * What moves the page on a focus waits for the end of the press that gave it: moved between
 * the button's down and its up, the element pressed would never get its click.
 */
export function useAfterPress() {
  const pressed = useRef(false);
  const due = useRef<(() => void) | null>(null);
  const onPointerDownCapture = useCallback(() => {
    if (pressed.current) return;
    pressed.current = true;
    const released = () => {
      window.removeEventListener('pointerup', released, true);
      window.removeEventListener('pointercancel', released, true);
      // The click comes right after the release.
      setTimeout(() => {
        pressed.current = false;
        const run = due.current;
        due.current = null;
        run?.();
      });
    };
    window.addEventListener('pointerup', released, true);
    window.addEventListener('pointercancel', released, true);
  }, []);
  const afterPress = useCallback((run: () => void) => {
    if (pressed.current) due.current = run;
    else run();
  }, []);
  return { onPointerDownCapture, afterPress };
}
