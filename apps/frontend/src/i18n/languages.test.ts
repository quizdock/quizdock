import { afterEach, describe, expect, it, vi } from 'vitest';

describe('supportedLngs', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  it('ships English only, including translation staging builds', async () => {
    const { supportedLngs } = await import('./languages');
    expect(supportedLngs).toEqual(['en']);
    vi.stubEnv('VITE_LOCALES_IN_PROGRESS', 'all');
    vi.resetModules();
    const staged = await import('./languages');
    expect(staged.supportedLngs).toEqual(['en']);
  });
});
