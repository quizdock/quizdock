import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { GameSocket } from './game-client';

const { config } = vi.hoisted(() => ({ config: { APP_VERSION: 'v1.0.0' } }));
vi.mock('../config', () => config);

const page = (entry: string) =>
  `<!doctype html><html><head><script src="/config.js"></script>` +
  `<script type="module" crossorigin src="/assets/${entry}.js"></script></head></html>`;
const reload = vi.fn();
let served = 'old';
let say: (version: string) => void;
let version: typeof import('./page-version');

/** The looks due by now, and what they fetch, done. */
const pass = (ms = 0) => vi.advanceTimersByTimeAsync(ms);
/** What a reload does to the page: the module starts anew, the tab's storage stays. */
const open = async (path: string, entry = 'old') => {
  vi.resetModules();
  window.history.replaceState(null, '', path);
  document.head.innerHTML = new DOMParser().parseFromString(
    page(entry),
    'text/html',
  ).head.innerHTML;
  version = await import('./page-version');
  version.followServerVersion({
    on: (_: string, h: (p: { version: string }) => void) => (say = (v) => h({ version: v })),
  } as unknown as GameSocket);
};

describe('a page left open across an upgrade', () => {
  beforeEach(async () => {
    vi.useFakeTimers();
    config.APP_VERSION = 'v1.0.0';
    served = 'old';
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(page(served))),
    );
    vi.stubGlobal('location', {
      get pathname() {
        return document.location.pathname;
      },
      reload,
    });
    await open('/join/482913');
  });
  afterEach(() => {
    vi.clearAllTimers();
    vi.useRealTimers();
    vi.unstubAllGlobals();
    sessionStorage.clear();
    document.head.innerHTML = '';
    reload.mockClear();
  });

  it('reloads when the server is another release and serves another page', async () => {
    served = 'new';
    say('1.1.0');
    await pass();
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('stays while the server is its own release, however it is written', async () => {
    served = 'new';
    say('1.0.0');
    await pass(60_000);
    expect(fetch).not.toHaveBeenCalled();
    expect(reload).not.toHaveBeenCalled();
  });

  it('a development build, on either side, is never compared', async () => {
    served = 'new';
    say('dev');
    await pass(10_000);
    config.APP_VERSION = 'dev';
    await open('/join/482913');
    say('1.1.0');
    await pass(10_000);
    expect(reload).not.toHaveBeenCalled();
  });

  it('waits for the new page: the server may be replaced first', async () => {
    say('1.1.0');
    await pass(6_000);
    expect(reload).not.toHaveBeenCalled();
    vi.mocked(fetch).mockRejectedValueOnce(new Error('down'));
    await pass(2_000);
    served = 'new';
    await pass(2_000);
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('once for a version: a cache giving the old page back is no loop', async () => {
    served = 'new';
    say('1.1.0');
    await pass();
    await open('/join/482913');
    say('1.1.0');
    await pass(60_000);
    expect(reload).toHaveBeenCalledTimes(1);
    // The next upgrade is another matter.
    say('1.2.0');
    await pass();
    expect(reload).toHaveBeenCalledTimes(2);
  });

  it('gives up when the page served stays this one', async () => {
    say('1.1.0');
    await pass(20 * 60_000);
    expect(vi.mocked(fetch).mock.calls).toHaveLength(150);
    served = 'new';
    await pass(60_000);
    expect(reload).not.toHaveBeenCalled();
  });

  it('never away from a game, where something may be being written; once back on one', async () => {
    served = 'new';
    await open('/quizzes/q1');
    say('1.1.0');
    await pass(60_000);
    expect(fetch).not.toHaveBeenCalled();
    window.history.replaceState(null, '', '/session/482913/console');
    await pass(2_000);
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('waits for an answer kept while the connection was down', async () => {
    served = 'new';
    version.holdPage(true);
    say('1.1.0');
    await pass(10_000);
    expect(reload).not.toHaveBeenCalled();
    version.holdPage(false);
    await pass(2_000);
    expect(reload).toHaveBeenCalledTimes(1);
  });
});
