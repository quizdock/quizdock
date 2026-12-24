import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { interactions } from '@quiz-dock/contracts';
import { describe, expect, it } from 'vitest';

/** Every source file under a folder: tests and the generated client left out. */
function sources(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return name === 'generated' ? [] : sources(path);
    return /\.tsx?$/.test(name) && !/\.test\.tsx?$/.test(name) ? [path] : [];
  });
}

describe('no screen tests an interaction’s name (SPECIFICATIONS-ANSWER-MODEL §8 quater)', () => {
  const root = resolve(process.cwd(), 'src');
  const names = interactions
    .all()
    .map((d) => d.name)
    .join('|');
  // An interaction, or what its response is made of, compared to a name.
  const TESTED = new RegExp(
    `(?:[!=]==?\\s*'(?:${names})'|case\\s+'(?:${names})'\\s*:|\\bbaseType\\s*[!=]==?\\s*')`,
  );
  /** Where an interaction is said: the registries, and what the live screens read of one. */
  const REGISTRIES = [
    'game/interaction.ts',
    'game/live-interactions.tsx',
    'routes/interaction-editors.tsx',
    'routes/interaction-model.ts',
  ];
  /** An administration setting may be a `choice` too: another word, not an interaction. */
  const OTHERS = ['routes/admin/setting-editor.tsx'];

  it('knows what it looks for', () => {
    expect(names).toBe('choice|order|match|textEntry');
    expect(TESTED.test(`if (caps.interaction === 'choice') {`)).toBe(true);
    expect(TESTED.test(`question.interaction.kind !== 'order'`)).toBe(true);
    expect(TESTED.test(`{caps.baseType === 'float' && <NumericSection />}`)).toBe(true);
    expect(TESTED.test(`interactionModel(caps.interaction).ranked`)).toBe(false);
    expect(TESTED.test(`item.kind === 'question'`)).toBe(false);
    for (const file of REGISTRIES) expect(statSync(join(root, file)).isFile(), file).toBe(true);
  });

  it('they ask its registries instead', () => {
    const found = sources(root).flatMap((file) => {
      const where = relative(root, file);
      if ([...REGISTRIES, ...OTHERS].includes(where)) return [];
      return readFileSync(file, 'utf8')
        .split('\n')
        .flatMap((line, i) => (TESTED.test(line) ? [`${where}:${i + 1}`] : []));
    });
    expect(found).toEqual([]);
  });
});

describe('no screen names an interaction’s own field (SPECIFICATIONS-ANSWER-MODEL §8 sexies)', () => {
  const root = resolve(process.cwd(), 'src');
  const names = interactions
    .all()
    .flatMap((d) => (d.own ?? []).map((f) => f.name))
    .join('|');
  // Read, given or listed; not a method called (`text.match(…)`).
  const NAMED = new RegExp(
    `\\.(?:${names})\\b(?!\\()|(?<![\\w'-])(?:${names})\\??\\s*:|'(?:${names})'`,
  );
  /** Where an interaction is said: the registries, and the match's own fields in the editor. */
  const SAID = [
    'game/live-interactions.tsx',
    'routes/interaction-editors.tsx',
    'routes/interaction-model.ts',
    'routes/match-editor.tsx',
  ];

  it('knows what it looks for', () => {
    expect(names).toBe('match');
    expect(NAMED.test(`opt.match || '—'`)).toBe(true);
    expect(NAMED.test(`match: o.match ?? '',`)).toBe(true);
    expect(NAMED.test('path.match(/x/)')).toBe(false);
    for (const file of SAID) expect(statSync(join(root, file)).isFile(), file).toBe(true);
  });

  it('they carry them in `fields`, whatever they are', () => {
    const found = sources(root).flatMap((file) => {
      const where = relative(root, file);
      if (SAID.includes(where)) return [];
      return readFileSync(file, 'utf8')
        .split('\n')
        .flatMap((line, i) => (NAMED.test(line) ? [`${where}:${i + 1}`] : []));
    });
    expect(found).toEqual([]);
  });
});
