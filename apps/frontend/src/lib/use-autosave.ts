import { useCallback, useEffect, useRef, useState } from 'react';
import type { SaveStatus } from '@/components/save-state';

/**
 * Saves what is being written a moment after its last change, one request at a time: what changed
 * while one was on its way goes in the next. `flush` sends it at once, for an action that needs it
 * on the server; it says whether all of it is there. Leaving the page sends what is left.
 *
 * `value` is compared by what `same` says; `ready` keeps back what cannot be saved yet.
 */
export function useAutosave<T>({
  value,
  same,
  ready,
  save,
  onError,
  delayMs = 600,
}: {
  value: T;
  same: (a: T, b: T) => boolean;
  ready: (value: T) => boolean;
  save: (value: T) => Promise<unknown>;
  onError: (error: unknown) => void;
  delayMs?: number;
}): { state: SaveStatus; flush: () => Promise<boolean> } {
  const [state, setState] = useState<SaveStatus>('idle');
  const kept = useRef(value);
  const running = useRef<Promise<boolean> | null>(null);
  const now = useRef({ value, same, ready, save, onError });
  now.current = { value, same, ready, save, onError };

  const flush = useCallback(() => {
    const run = async () => {
      let sent = false;
      while (!now.current.same(kept.current, now.current.value)) {
        const { value: next } = now.current;
        if (!now.current.ready(next)) break;
        setState('saving');
        try {
          await now.current.save(next);
        } catch (error) {
          setState('idle');
          now.current.onError(error);
          return false;
        }
        kept.current = next;
        sent = true;
      }
      const all = now.current.same(kept.current, now.current.value);
      setState((before) => (all && (sent || before === 'saved') ? 'saved' : 'idle'));
      return all;
    };
    running.current ??= run().finally(() => {
      running.current = null;
    });
    return running.current;
  }, []);

  useEffect(() => {
    const { same: equal, ready: can } = now.current;
    // While a request is on its way, it goes on with what is written by then.
    if (running.current) return;
    if (equal(kept.current, value)) return setState((s) => (s === 'saving' ? 'idle' : s));
    // Not to be saved as it is, whatever was about to go: nothing is on its way.
    if (!can(value)) return setState('idle');
    setState('saving');
    const timer = setTimeout(() => void flush(), delayMs);
    return () => clearTimeout(timer);
  }, [value, delayMs, flush]);

  useEffect(() => () => void flush(), [flush]);
  return { state, flush };
}
