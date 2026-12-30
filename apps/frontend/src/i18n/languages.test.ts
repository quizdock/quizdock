import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { UI_LANGUAGES } from '@quiz-dock/contracts';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// Read again by each test: the list is made as the module loads, from its environment.
beforeEach(() => vi.resetModules());

describe('nativeName', () => {
  it('says a language in its own words, or by its tag when no one knows it', async () => {
    const { nativeName } = await import('./languages');
    expect(nativeName('ko')).toBe('한국어');
    expect(nativeName('qaa')).toBe('qaa');
    // A tag a quiz may carry, though no language reads so.
    expect(nativeName('en-12')).toBe('en-12');
  });
});

describe('supportedLngs', () => {
  const released: readonly string[] = UI_LANGUAGES;
  const inProgress = readdirSync(`${__dirname}/locales`).filter((tag) => !released.includes(tag));

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('offers the released languages only, by default', async () => {
    const { supportedLngs } = await import('./languages');
    expect(supportedLngs).toEqual(released);
  });

  it('offers the locales in progress too on a translation staging', async () => {
    vi.stubEnv('VITE_LOCALES_IN_PROGRESS', 'all');
    const { supportedLngs } = await import('./languages');
    expect(supportedLngs).toEqual([...released, ...inProgress]);
  });
});

describe('the languages of the interface are listed once (`UI_LANGUAGES`)', () => {
  const root = resolve(__dirname, '../../../..');

  it('each has its translations, and its line in the translation form', async () => {
    const { languageOption } = await import('../lib/feedback');
    const form = readFileSync(`${root}/.github/ISSUE_TEMPLATE/translation.yml`, 'utf8');
    const options = [...form.matchAll(/^ +- (.+ \([\w-]+\))$/gm)].map(([, option]) => option);
    expect(options).toEqual(UI_LANGUAGES.map(languageOption));
    for (const lang of UI_LANGUAGES)
      expect(existsSync(`${__dirname}/locales/${lang}/common.json`), lang).toBe(true);
  });

  it('no other file lists them again, names them or reads their tags its own way', () => {
    const files = execFileSync('git', ['ls-files', 'apps', 'packages'], { cwd: root })
      .toString()
      .split('\n')
      .filter(
        (file) =>
          /^\w+\/[\w-]+\/src\/.+\.tsx?$/.test(file) && !/\.(test|spec)\.|\/generated\//.test(file),
      );
    const itsOwnWay = /DisplayNames|LANGUAGE_RE\b|'fr', *'|^ *'pt-BR',$|anguage\.split\('-'\)/m;
    const found = files.filter((file) => itsOwnWay.test(readFileSync(`${root}/${file}`, 'utf8')));
    expect(found).toEqual([
      'apps/frontend/src/i18n/languages.ts',
      'packages/contracts/src/languages.ts',
    ]);
  });
});
