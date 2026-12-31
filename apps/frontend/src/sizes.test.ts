import { describe, expect, it } from 'vitest';
import { cn } from './lib/utils';

/**
 * The app goes from a phone to a UHD wall: whatever has a size is written in the text's own
 * unit, never in pixels, which would shrink as the screen grows. And a live screen's texts
 * take the sizes of index.css (`text-live-*`), so that two pages say one thing in one size.
 * Hairlines (`border`, `ring-1`) and shadows are not sizes.
 */
const sources = import.meta.glob<string>(['./**/*.{ts,tsx}', '!**/*.test.*', '!./api/**'], {
  query: '?raw',
  import: 'default',
  eager: true,
});

/** The one canvas with a size of its own: 1280 × 720, scaled as a whole (`ScaledStage`). */
const CANVAS = "stage: 'text-[20px]'";
/** The sizes an author picks for a slide's texts: content, not interface. */
const SLIDE =
  /medium: '|large: '|leading-tight font-bold text-balance|leading-snug font-semibold text-balance/;

const lines = (keep: (file: string) => boolean) =>
  Object.entries(sources)
    .filter(([file]) => keep(file))
    .flatMap(([file, source]) =>
      source
        .split('\n')
        .filter((line) => !line.includes(CANVAS) && !/^\s*(\*|\/\/|\/\*)/.test(line))
        .map((line) => `${file}: ${line.trim()}`),
    );

describe('sizes', () => {
  it('none in pixels, anywhere', () => {
    expect(Object.keys(sources).length).toBeGreaterThan(200);
    expect(
      lines(() => true).filter((line) =>
        /-\[[^\]' ]*\d(\.\d+)?px|size=\{\d+\}/.test(line.replace(/shadow-\[[^\]]*\]/g, '')),
      ),
    ).toEqual([]);
  });

  it('a live screen’s texts take the shared ones', () => {
    const live = lines((file) => /^\.\/(game|interactions)\/|\/(screen|player)-page\./.test(file));
    expect(
      live.filter((line) => /text-\[(?!1em\])[\d.]+em\]/.test(line) && !SLIDE.test(line)),
    ).toEqual([]);
  });

  it('a size and a colour live together, a later size replaces the first', () => {
    expect(cn('text-live-sm', 'text-muted-foreground')).toBe('text-live-sm text-muted-foreground');
    expect(cn('text-live-sm', 'text-live-xl')).toBe('text-live-xl');
  });
});
