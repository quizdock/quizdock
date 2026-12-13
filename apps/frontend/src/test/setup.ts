import { MotionGlobalConfig } from 'motion/react';
import '@testing-library/jest-dom/vitest';
import { loadLanguages } from '../i18n';

// The French texts (and English, the fallback) before any test: t() then returns them at once.
await loadLanguages();

// Node ≥ 25 ships experimental `localStorage`/`sessionStorage` globals (undefined
// unless --localstorage-file is set); vitest's jsdom env keeps existing globals,
// so the page gets none. A minimal in-memory Storage stands in.
class MemoryStorage implements Storage {
  private map = new Map<string, string>();
  get length() {
    return this.map.size;
  }
  key(i: number) {
    return [...this.map.keys()][i] ?? null;
  }
  getItem(k: string) {
    return this.map.get(k) ?? null;
  }
  setItem(k: string, v: string) {
    this.map.set(k, String(v));
  }
  removeItem(k: string) {
    this.map.delete(k);
  }
  clear() {
    this.map.clear();
  }
}
for (const name of ['localStorage', 'sessionStorage'] as const) {
  if (globalThis[name] === undefined) {
    Object.defineProperty(globalThis, name, {
      value: new MemoryStorage(),
      configurable: true,
      writable: true,
    });
  }
}

// jsdom n'implémente pas scrollTo ; TanStack Router l'appelle (scroll restoration).
window.scrollTo = () => undefined;

// jsdom has no matchMedia; the editor picks its layout from it. Tests run on a laptop's
// width (1440 px): side by side, in columns, without the room of a large screen.
const minWidthPx = (query: string) => {
  const m = /min-width:\s*([\d.]+)(px|rem)/.exec(query);
  return m ? Number(m[1]) * (m[2] === 'rem' ? 16 : 1) : null;
};
window.matchMedia ??= (query: string) =>
  ({
    matches: (minWidthPx(query) ?? Infinity) <= 1440,
    media: query,
    onchange: null,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
    addListener: () => undefined,
    removeListener: () => undefined,
    dispatchEvent: () => false,
  }) as MediaQueryList;

// The motion layer (UI system §1.8) jumps to its end states: tests read the screens, not their transitions.
MotionGlobalConfig.skipAnimations = true;

// jsdom lays nothing out: a Range has no rectangles. The rich text editor asks for them
// to scroll its caret into view (after an insertion, a variable picked).
Range.prototype.getClientRects ??= () => [] as unknown as DOMRectList;
Range.prototype.getBoundingClientRect ??= () => new DOMRect();
