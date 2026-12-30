import { describe, expect, it } from 'vitest';
import { baseLanguage, isLanguage, spokenAs, UI_LANGUAGES } from '../src';

describe('a language', () => {
  it('is any BCP 47 tag, short enough to be kept', () => {
    for (const tag of [...UI_LANGUAGES, 'rcf', 'sr-Latn', 'es-MX'])
      expect(isLanguage(tag)).toBe(true);
    for (const tag of ['', 'F', 'FR', 'french', 'fr_CA', ' fr', 'fr-', 'sr-Latn-RS-x'])
      expect(isLanguage(tag), tag).toBe(false);
  });

  it('is read as itself, else as its base, among those spoken', () => {
    expect(baseLanguage('zh-TW')).toBe('zh');
    expect(spokenAs('ZH-tw', UI_LANGUAGES)).toBe('zh-TW');
    expect(spokenAs('fr-CA', UI_LANGUAGES)).toBe('fr');
    expect(spokenAs('pt', UI_LANGUAGES)).toBeNull();
    expect(spokenAs('rcf', UI_LANGUAGES)).toBeNull();
  });
});
