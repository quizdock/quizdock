import i18next from 'i18next';
import { afterEach, describe, expect, it } from 'vitest';
import './index';
import { setInterfaceLanguage } from './interface-language';

describe('the OUST interface language', () => {
  afterEach(() => setInterfaceLanguage(null));

  it('keeps English when a different language is requested', async () => {
    await setInterfaceLanguage('tr-TR');
    expect(i18next.language).toBe('en');
    expect(document.documentElement.lang).toBe('en');
    expect(document.documentElement.dir).toBe('ltr');
    expect(i18next.t('live:control.start')).not.toBe('control.start');
  });

  it('also keeps English for unsupported languages', async () => {
    await setInterfaceLanguage('ko');
    expect(i18next.language).toBe('en');
  });
});
