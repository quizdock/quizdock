import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';

function sources(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory())
      return name === 'node_modules' || name === 'dist' ? [] : sources(path);
    return /\.tsx?$/.test(name) ? [path] : [];
  });
}

const LIBRARY =
  /from\s+['"]@longsightgroup\/qti3-core['"]|require\(\s*['"]@longsightgroup\/qti3-core['"]\s*\)/;

/**
 * The adapter's border (SPECIFICATIONS-ANSWER-MODEL §2): one file imports the QTI
 * library, so its types never reach the game, the contracts or the screens, and
 * replacing the engine is replacing that file.
 */
describe('the QTI library behind its adapter', () => {
  const repo = resolve(process.cwd(), '..', '..');
  const importers = (dir: string) =>
    sources(join(repo, dir))
      .filter((file) => LIBRARY.test(readFileSync(file, 'utf8')))
      .map((file) => relative(repo, file));

  it('is imported by the runtime alone in the backend', () => {
    expect(importers('apps/backend/src')).toEqual(['apps/backend/src/qti/qflowlearn-runtime.ts']);
  });

  it('is never imported by the contracts nor the frontend', () => {
    expect(importers('packages/contracts/src')).toEqual([]);
    expect(importers('apps/frontend/src')).toEqual([]);
  });
});
