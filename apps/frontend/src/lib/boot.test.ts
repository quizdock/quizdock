import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { applyColorMode, setDevicePref, startColorMode } from './color-mode';

const boot = readFileSync('public/boot.js', 'utf8');
const run = () => new Function(boot)() as void;
const isDarkNow = () => document.documentElement.classList.contains('dark');

/** What `boot.js` draws the splash in must be what the application then takes. */
describe('boot.js, before the application', () => {
  afterEach(() => {
    localStorage.clear();
    setDevicePref('auto');
    startColorMode('auto');
    window.history.replaceState(null, '', '/');
    delete (window as { __APP_CONFIG__?: unknown }).__APP_CONFIG__;
    document.body.innerHTML = '';
    vi.unstubAllGlobals();
  });

  const cases = ['light', 'dark', 'auto'].flatMap((forced) =>
    ['light', 'dark', 'auto'].flatMap((pref) =>
      [true, false].flatMap((system) =>
        ['/', '/quizzes', '/join/123456', '/joining', '/session/123456/projection'].map(
          (path) => [forced, pref, system, path] as const,
        ),
      ),
    ),
  );
  it('chooses light or dark as the application does', () => {
    for (const [forced, pref, system, path] of cases) {
      vi.stubGlobal('matchMedia', () => ({ matches: system, addEventListener: () => undefined }));
      window.history.replaceState(null, '', path);
      setDevicePref(pref as 'auto');
      startColorMode(forced as 'auto');
      applyColorMode();
      const expected = isDarkNow();
      document.documentElement.classList.remove('dark');
      (window as { __APP_CONFIG__?: unknown }).__APP_CONFIG__ = { look: { colorMode: forced } };
      run();
      expect([forced, pref, system, path, isDarkNow()]).toEqual([
        forced,
        pref,
        system,
        path,
        expected,
      ]);
    }
  });

  it('offers to load again when a script does not come, not for a picture', () => {
    document.body.innerHTML = '<div id="splash"></div><img /><script type="text/plain"></script>';
    run();
    const splash = document.getElementById('splash')!;
    document.querySelector('img')!.dispatchEvent(new Event('error'));
    expect(splash).not.toHaveClass('failed');
    document.querySelector('script')!.dispatchEvent(new Event('error'));
    expect(splash).toHaveClass('failed');
  });
});
