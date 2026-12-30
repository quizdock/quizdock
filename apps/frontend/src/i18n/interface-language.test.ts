import i18next from 'i18next';
import { afterEach, describe, expect, it } from 'vitest';
import './index';
import { setInterfaceLanguage } from './interface-language';

describe('the interface language (#209)', () => {
  afterEach(() => setInterfaceLanguage(null));

  it.each([
    ['tr-TR', 'tr'],
    ['fr', 'fr'],
  ])(
    'switches to a language the app speaks (%s), loading it first, and back',
    async (tag, lang) => {
      const english = i18next.t('live:control.start');
      await setInterfaceLanguage(tag);
      expect(i18next.language).toBe(lang);
      expect(document.documentElement.lang).toBe(lang);
      expect(i18next.t('live:control.start')).not.toBe('control.start');
      expect(i18next.t('live:control.start')).not.toBe(english);
      await setInterfaceLanguage(null);
      expect(i18next.language).toBe('en'); // tests pin the instance to English
    },
  );

  it("falls back to the instance's for a language the app does not speak", async () => {
    await setInterfaceLanguage('qaa');
    expect(i18next.language).toBe('en');
  });
});
