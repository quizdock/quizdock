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
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('offers the released languages only, by default', async () => {
    const { supportedLngs } = await import('./languages');
    expect(supportedLngs).toContain('fr');
    expect(supportedLngs).not.toContain('et');
  });

  it('offers the locales in progress too on a translation staging', async () => {
    vi.stubEnv('VITE_LOCALES_IN_PROGRESS', 'all');
    const { supportedLngs } = await import('./languages');
    expect(supportedLngs).toContain('fr');
    expect(supportedLngs).toContain('et');
  });
});
