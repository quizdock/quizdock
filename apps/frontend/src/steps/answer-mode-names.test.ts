import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

/** Every source file under a folder: tests and the generated client left out. */
function sources(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return name === 'generated' ? [] : sources(path);
    return /\.tsx?$/.test(name) && !/\.test\.tsx?$/.test(name) ? [path] : [];
  });
}

describe('no screen tests an answer mode’s name (SPECIFICATIONS-STEP-MODEL §2)', () => {
  const root = resolve(process.cwd(), 'src');
  // An answer mode, or the type of a typed answer, compared to a name.
  const TESTED = /\b(?:answerMode|inputType)\s*[!=]==?\s*'/;
  /** Where a mode is said: its own registries, which tell its typed answers apart. */
  const REGISTRIES = [
    'game/answer-modes.tsx',
    'routes/answer-mode-editors.tsx',
    'routes/answer-mode-model.ts',
  ];

  it('knows what it looks for', () => {
    expect(TESTED.test(`if (caps.answerMode === 'input') {`)).toBe(true);
    expect(TESTED.test(`caps.answerMode !== 'pick'`)).toBe(true);
    expect(TESTED.test(`{caps.inputType === 'number' && <NumericSection />}`)).toBe(true);
    expect(TESTED.test(`answerModeLive(caps.answerMode).pinned`)).toBe(false);
    for (const file of REGISTRIES) expect(statSync(join(root, file)).isFile(), file).toBe(true);
  });

  it('they ask its registries instead', () => {
    const found = sources(root).flatMap((file) => {
      const where = relative(root, file);
      if (REGISTRIES.includes(where)) return [];
      return readFileSync(file, 'utf8')
        .split('\n')
        .flatMap((line, i) => (TESTED.test(line) ? [`${where}:${i + 1}`] : []));
    });
    expect(found).toEqual([]);
  });
});
