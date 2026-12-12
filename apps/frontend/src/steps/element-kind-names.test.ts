import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { elementKinds } from '@quiz-dock/contracts';
import { describe, expect, it } from 'vitest';
import { drawerOf } from './element-kind-ui';

/** Every source file under a folder: tests and the generated client left out. */
function sources(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return name === 'generated' ? [] : sources(path);
    return /\.tsx?$/.test(name) && !/\.test\.tsx?$/.test(name) ? [path] : [];
  });
}

/**
 * The kinds a step carries besides its own media. A picture, a video and a sound are
 * also what a media is (`media.visual.kind`), which a screen must tell apart to draw
 * it: those names are not looked for.
 */
const MEDIA = ['image', 'video', 'audio'];

describe('no screen tests an element kind’s name (SPECIFICATIONS-STEP-MODEL §2)', () => {
  const root = resolve(process.cwd(), 'src');
  const kinds = elementKinds
    .all()
    .map((k) => k.name as string)
    .filter((name) => !MEDIA.includes(name));
  const names = kinds.join('|');
  // What holds a kind (a kind, a selection, a moment, a row's key) compared to a name.
  const TESTED = new RegExp(`\\b(?:kind|selected|selection|step|key)\\s*[!=]==?\\s*'(?:${names})'`);
  /** Where a name is told apart on purpose, and why. */
  const ALLOWED: Record<string, string> = {
    // The one `question:hint` event of the family: its kind names the view's field.
    'game/use-game-session.ts': `p.kind === 'fifty' ? { fifty: p } : { hint: p }`,
  };

  it('knows the kinds it looks for', () => {
    expect(kinds).toEqual(['reveal', 'hint', 'fifty', 'explanation']);
    expect(TESTED.test(`if (kind === 'hint') {`)).toBe(true);
    expect(TESTED.test(`) : selected === 'fifty' && fifty ? (`)).toBe(true);
    expect(TESTED.test(`const opens = r.key === 'reveal' ? 'image' : r.key;`)).toBe(true);
    expect(TESTED.test(`step === 'hint' || step === 'fifty'`)).toBe(true);
    expect(TESTED.test(`e.kind !== 'explanation'`)).toBe(true);
    // A game's phase and a sound effect bear the same words: not a kind.
    expect(TESTED.test(`if (period === 'reveal') {`)).toBe(false);
    expect(TESTED.test(`else if (effect === 'hint') play();`)).toBe(false);
    // A name given, not tested.
    expect(TESTED.test(`elements.push({ kind: 'reveal', from, to });`)).toBe(false);
  });

  it('they read its registry instead', () => {
    const found = sources(root).flatMap((file) =>
      readFileSync(file, 'utf8')
        .split('\n')
        .flatMap((line, i) => {
          const where = relative(root, file);
          if (!TESTED.test(line)) return [];
          return ALLOWED[where] && line.includes(ALLOWED[where]) ? [] : [`${where}:${i + 1}`];
        }),
    );
    expect(found).toEqual([]);
  });

  it('a kind set in another’s drawer opens that one; the others, and the time, their own', () => {
    expect(drawerOf('reveal')).toBe('image');
    for (const kind of ['image', 'video', 'audio', 'hint', 'fifty', 'explanation', 'time']) {
      expect(drawerOf(kind)).toBe(kind);
    }
  });
});
