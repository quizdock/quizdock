import { APP_VERSION } from '../config';
import type { GameSocket } from './game-client';

/**
 * A page left open across an upgrade (a phone in a game, a projection) would read messages
 * it does not know: the server says its version on each connection, and a live page of
 * another version reloads itself once, taking its place back as after any reload.
 */

/** Between two looks at the served page: it may be replaced some time after the server. */
const RETRY_MS = 2_000;
/** Five minutes; beyond, the instance serves another version's page and means to. */
const MAX_LOOKS = 150;
/** The server's version this tab last reloaded for: never twice in a row for the same one. */
const RELOADED_KEY = 'live.reloaded-for';
/** The game's pages. Elsewhere (the editor) a reload could lose what is being written. */
const LIVE_PAGE = /^\/(?:session|join)\/\d/;

let serverVersion: string | null = null;
let looks = 0;
let timer: ReturnType<typeof setTimeout> | null = null;
let held = false;

const bare = (version: string) => version.trim().replace(/^v/, '');

/** Whether the server is another release than this page. A development build has none to compare. */
function outdated(): boolean {
  const [server, page] = [bare(serverVersion ?? 'dev'), bare(APP_VERSION)];
  return server !== 'dev' && page !== 'dev' && server !== page;
}

/** The page's entry script, named after its content: another one is another build. */
export function entryOf(html: Document): string | null {
  return html.querySelector('script[type="module"][src]')?.getAttribute('src') ?? null;
}

/** Whether a reload would bring another page than this one. */
async function anotherPageIsServed(): Promise<boolean> {
  const own = entryOf(document);
  const res = await fetch('/', { cache: 'no-store' });
  if (!own || !res.ok) return false;
  const served = entryOf(new DOMParser().parseFromString(await res.text(), 'text/html'));
  return served !== null && served !== own;
}

/** Noted before reloading; false when it already was, or cannot be: a page never reloads in a loop. */
function firstReloadFor(version: string): boolean {
  try {
    if (sessionStorage.getItem(RELOADED_KEY) === version) return false;
    sessionStorage.setItem(RELOADED_KEY, version);
    return sessionStorage.getItem(RELOADED_KEY) === version;
  } catch {
    return false;
  }
}

/** Outside React on purpose: a page an unknown message broke still reloads. */
async function look(): Promise<void> {
  timer = null;
  if (!outdated()) return;
  if (!held && LIVE_PAGE.test(window.location.pathname)) {
    looks += 1;
    // Held meanwhile (the look takes a moment): next time.
    if ((await anotherPageIsServed().catch(() => false)) && !held) {
      if (serverVersion && firstReloadFor(serverVersion)) window.location.reload();
      return;
    }
  }
  if (looks < MAX_LOOKS && !timer) timer = setTimeout(() => void look(), RETRY_MS);
}

/** Follows the version of the server a socket reaches, said again on each reconnection. */
export function followServerVersion(socket: GameSocket): void {
  socket.on('server:version', ({ version }) => {
    serverVersion = version;
    looks = 0;
    if (timer) clearTimeout(timer);
    void look();
  });
}

/** Holds the reload back while the page keeps something not sent yet (an answer). */
export function holdPage(hold: boolean): void {
  held = hold;
}
