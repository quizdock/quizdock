import { describe, expect, it } from 'vitest';
import {
  baseLanguage,
  commonLanguage,
  isInLanguage,
  isLanguage,
  oneLanguage,
  readLanguage,
  spokenAs,
  UI_LANGUAGES,
} from '../src';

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

describe('a content in several languages, or whose language is not said', () => {
  it('is written as any other, and is in no single one', () => {
    for (const tag of ['mul', 'und']) {
      expect(isLanguage(tag)).toBe(true);
      expect(oneLanguage(tag)).toBeNull();
      expect(spokenAs(tag, UI_LANGUAGES)).toBeNull();
    }
    expect(oneLanguage('fr')).toBe('fr');
  });

  it('a file’s language is read however it is written, and not said when it is none', () => {
    expect([' FR', 'pt_br', 'zh-tw', 'mul'].map(readLanguage)).toEqual([
      'fr',
      'pt-BR',
      'zh-TW',
      'mul',
    ]);
    expect(['french', '??', ''].map(readLanguage)).toEqual(['und', 'und', 'und']);
  });

  it.each([
    [[], 'und'],
    [['und', 'und'], 'und'],
    [['fr', 'und', 'fr'], 'fr'],
    [['fr', 'fr-CA'], 'fr'],
    [['pt-PT', 'pt-BR'], 'pt'],
    [['zh', 'zh-TW'], 'mul'],
    [['fr', 'de'], 'mul'],
    [['fr', 'mul'], 'mul'],
  ])('%j together: %s', (tags, common) => expect(commonLanguage(tags)).toBe(common));

  it('one not said is found whatever the filter; one in several, by that alone', () => {
    expect(isInLanguage('und', 'fr')).toBe(true);
    expect(isInLanguage('mul', 'mul')).toBe(true);
    expect(isInLanguage('mul', 'fr')).toBe(false);
  });
});
