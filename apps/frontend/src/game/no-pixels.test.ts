import { describe, expect, it } from 'vitest';

/**
 * A live screen goes from a phone to a UHD wall: whatever has a size is written in the text's
 * own (`em`), never in pixels, which would shrink as the screen grows. Hairlines (`border`,
 * `ring-1`) are not sizes.
 */
const sources = import.meta.glob<string>(
  [
    './**/*.{ts,tsx}',
    '../interactions/**/*.{ts,tsx}',
    '../routes/{screen,player}-page.tsx',
    '!**/*.test.*',
  ],
  { query: '?raw', import: 'default', eager: true },
);

/** The one canvas with a size of its own: 1280 × 720, scaled as a whole (`ScaledStage`). */
const CANVAS = "stage: 'text-[20px]'";

describe('the live screens', () => {
  it('are read', () => {
    expect(Object.keys(sources).length).toBeGreaterThan(40);
  });

  it('hold no size in pixels', () => {
    const found = Object.entries(sources).flatMap(([file, source]) =>
      source
        .split('\n')
        .filter((line) => !line.includes(CANVAS) && !/^\s*(\*|\/\/|\/\*)/.test(line))
        .filter((line) => /\[[^\]]*\d(\.\d+)?px|size=\{\d+\}/.test(line))
        .map((line) => `${file}: ${line.trim()}`),
    );
    expect(found).toEqual([]);
  });
});
