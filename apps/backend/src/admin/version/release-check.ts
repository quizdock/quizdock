import type {
  LatestRelease,
  ReleaseHighlight,
  VersionStatus,
  WhatsNew,
} from '@quiz-dock/contracts';
import { appVersion } from '../../common/app-version';
import { RecordingOutput } from '../../cli/output';

/** The latest stable release: GitHub leaves the drafts and pre-releases out. */
export const RELEASES_URL = 'https://api.github.com/repos/quizdock/quizdock/releases/latest';
/** The notes of one release, by its tag. */
export const RELEASE_BY_TAG_URL = (version: string) =>
  `https://api.github.com/repos/quizdock/quizdock/releases/tags/v${version}`;
/** GitHub is asked at most once a day… */
export const CHECK_EVERY_S = 24 * 60 * 60;
/** …or an hour after it did not answer. */
export const RETRY_AFTER_S = 60 * 60;
const CACHE_KEY = 'version:latest';
const TIMEOUT_MS = 5_000;
const MAX_ITEMS = 40;
/** An announcement is a sentence or two: past this, it is cut at a word. */
export const ANNOUNCEMENT_MAX = 280;
/** Notes do not change once out: those of the running release are asked once a week. */
export const NOTES_KEPT_S = 7 * 24 * 60 * 60;
const MAX_HIGHLIGHTS = 12;

/** Where the answer is kept: Redis. */
export interface ReleaseCache {
  get(key: string): Promise<string | null>;
  set(key: string, value: string, mode: 'EX', seconds: number): Promise<unknown>;
}

type Parsed = { core: [number, number, number]; pre: boolean };

function parse(version: string): Parsed | null {
  const m = /^v?(\d+)\.(\d+)\.(\d+)(-[0-9A-Za-z.-]+)?$/.exec(version.trim());
  return m ? { core: [+m[1], +m[2], +m[3]], pre: !!m[4] } : null;
}

/** Whether `latest` comes after `current`; never for a `dev` build, which has no version. */
export function isNewer(latest: string, current: string): boolean {
  const a = parse(latest);
  const b = parse(current);
  if (!a || !b) return false;
  for (let i = 0; i < 3; i++) if (a.core[i] !== b.core[i]) return a.core[i] > b.core[i];
  // The same numbers: the release is newer than its own release candidate.
  return !a.pre && b.pre;
}

/**
 * The items of a release's body, by section: *What's Changed* (GitHub's own
 * notes, each without its author and link, the merges of `dev` into `main` left
 * out) and *Upgrading*, as written.
 */
export function releaseItems(body: string): Pick<LatestRelease, 'changes' | 'upgrading'> {
  const changes: string[] = [];
  const upgrading: string[] = [];
  let section = '';
  for (const raw of body.split(/\r?\n/)) {
    const heading = /^#{1,6}\s+(.*)$/.exec(raw);
    if (heading) {
      section = heading[1].trim().toLowerCase();
      continue;
    }
    const item = /^\s*[*-]\s+(.+)$/.exec(raw)?.[1].trim();
    if (!item) continue;
    if (section.startsWith("what's changed")) {
      const text = item.replace(/\s+by @[\w-]+(\[bot\])? in https?:\/\/\S+$/, '').trim();
      if (!/^merge\b/i.test(text) && changes.length < MAX_ITEMS) changes.push(text);
    } else if (section.startsWith('upgrading') && upgrading.length < MAX_ITEMS) {
      upgrading.push(item);
    }
  }
  return { changes, upgrading };
}

/**
 * A release's announcement: what its notes say before their first heading, as
 * one line of plain text. Marks of Markdown are dropped (a link keeps its text),
 * nothing is laid out, and what runs past `ANNOUNCEMENT_MAX` is cut at a word.
 */
export function releaseAnnouncement(body: string): string {
  const lines: string[] = [];
  for (const raw of body.replace(/<!--[\s\S]*?-->/g, '').split(/\r?\n/)) {
    if (/^#{1,6}\s/.test(raw)) break;
    lines.push(raw.replace(/^\s*(?:>\s*)*(?:[*+-]\s+|\d+[.)]\s+)?/, ''));
  }
  const text = plain(lines.join(' '));
  if (text.length <= ANNOUNCEMENT_MAX) return text;
  const cut = text.slice(0, ANNOUNCEMENT_MAX);
  return `${cut.slice(0, Math.max(cut.lastIndexOf(' '), 1)).replace(/[\s.,;:]+$/, '')}…`;
}

/** Markdown as one line of plain text: marks dropped, a link keeps its text. */
function plain(markdown: string): string {
  return markdown
    .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/<[^>]+>/g, '')
    .replace(/(\*\*|__|~~|`)/g, '')
    .replace(/(^|\s)[*_](\S(?:.*?\S)?)[*_](?=[\s.,;:!?)]|$)/g, '$1$2')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * The items of the notes' *Highlights*, as plain text: an item that opens on a
 * bold phrase (`**Czech.** The interface…`) keeps it apart as its lead.
 */
export function releaseHighlights(body: string): ReleaseHighlight[] {
  const out: ReleaseHighlight[] = [];
  let inside = false;
  for (const raw of body.replace(/<!--[\s\S]*?-->/g, '').split(/\r?\n/)) {
    const heading = /^#{1,6}\s+(.*)$/.exec(raw);
    if (heading) {
      inside = heading[1].trim().toLowerCase().startsWith('highlights');
      continue;
    }
    const item = inside ? /^\s*[*-]\s+(.+)$/.exec(raw)?.[1].trim() : undefined;
    if (!item || out.length >= MAX_HIGHLIGHTS) continue;
    const bold = /^(?:\*\*|__)(.+?)(?:\*\*|__)\s*(.*)$/.exec(item);
    const highlight = bold
      ? { lead: plain(bold[1]), text: plain(bold[2]) }
      : { lead: '', text: plain(item) };
    if (highlight.lead || highlight.text) out.push(highlight);
  }
  return out;
}

/** GitHub's answer as a release, or `null` when it is not a stable one. */
export function readRelease(json: unknown): LatestRelease | null {
  const r = json as Record<string, unknown> | null;
  if (!r || r.draft === true || r.prerelease === true) return null;
  const tag = typeof r.tag_name === 'string' ? r.tag_name : '';
  if (!parse(tag) || parse(tag)!.pre) return null;
  return {
    version: tag.replace(/^v/, ''),
    publishedAt: typeof r.published_at === 'string' ? r.published_at : '',
    url: typeof r.html_url === 'string' ? r.html_url : '',
    announcement: releaseAnnouncement(typeof r.body === 'string' ? r.body : ''),
    ...releaseItems(typeof r.body === 'string' ? r.body : ''),
  };
}

interface Cached {
  release: LatestRelease | null;
  checkedAt: string;
  failed?: boolean;
}

/**
 * The latest release, read from GitHub at most once a day and kept in Redis,
 * so every page, every `qd` call and every replica share one answer.
 */
export class ReleaseCheck {
  constructor(
    private readonly redis: ReleaseCache,
    private readonly fetchFn: typeof fetch = fetch,
    private readonly now: () => Date = () => new Date(),
  ) {}

  async latest(current: string): Promise<Cached> {
    const kept = await this.redis.get(CACHE_KEY).catch(() => null);
    if (kept) {
      try {
        return JSON.parse(kept) as Cached;
      } catch {
        // Unreadable: asked again.
      }
    }
    const checkedAt = this.now().toISOString();
    let answer: Cached;
    try {
      const res = await this.fetchFn(RELEASES_URL, {
        headers: { accept: 'application/vnd.github+json', 'user-agent': `QuizDock/${current}` },
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      // No release yet is an answer too; any other refusal is a failure.
      if (res.status === 404) answer = { release: null, checkedAt };
      else if (!res.ok) throw new Error(`HTTP ${res.status}`);
      else answer = { release: readRelease(await res.json()), checkedAt };
    } catch {
      answer = { release: null, checkedAt, failed: true };
    }
    await this.redis
      .set(CACHE_KEY, JSON.stringify(answer), 'EX', answer.failed ? RETRY_AFTER_S : CHECK_EVERY_S)
      .catch(() => undefined);
    return answer;
  }

  /**
   * The news of one stable release, read from its notes on GitHub and kept a
   * week (an hour after a failure); `null` when it has none or is not found.
   */
  async notesOf(version: string): Promise<WhatsNew | null> {
    const key = `version:notes:${version}`;
    const kept = await this.redis.get(key).catch(() => null);
    if (kept) {
      try {
        return (JSON.parse(kept) as { news: WhatsNew | null }).news;
      } catch {
        // Unreadable: asked again.
      }
    }
    let news: WhatsNew | null = null;
    let keep = NOTES_KEPT_S;
    try {
      const res = await this.fetchFn(RELEASE_BY_TAG_URL(version), {
        headers: { accept: 'application/vnd.github+json', 'user-agent': `QuizDock/${version}` },
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      if (res.ok) {
        const r = (await res.json()) as Record<string, unknown>;
        const body = typeof r.body === 'string' ? r.body : '';
        const highlights = releaseHighlights(body);
        const announcement = releaseAnnouncement(body);
        if (r.draft !== true && (highlights.length || announcement)) {
          news = {
            version,
            publishedAt: typeof r.published_at === 'string' ? r.published_at : '',
            url: typeof r.html_url === 'string' ? r.html_url : '',
            announcement,
            highlights,
          };
        }
      } else if (res.status !== 404) throw new Error(`HTTP ${res.status}`);
    } catch {
      keep = RETRY_AFTER_S;
    }
    await this.redis.set(key, JSON.stringify({ news }), 'EX', keep).catch(() => undefined);
    return news;
  }
}

/**
 * The news of the release this instance runs, for an account that was there
 * before it came out: someone who arrived since has nothing to catch up on. A
 * development build or a release candidate has none, nor an instance that does
 * not ask GitHub (`UPDATE_CHECK=false`).
 */
export async function whatsNew(
  enabled: boolean,
  check: ReleaseCheck,
  accountSince: Date,
  current = appVersion(),
): Promise<WhatsNew | null> {
  const version = parse(current);
  if (!enabled || !version || version.pre) return null;
  const news = await check.notesOf(current.replace(/^v/, ''));
  if (!news) return null;
  const out = Date.parse(news.publishedAt);
  return Number.isNaN(out) || accountSince.getTime() < out ? news : null;
}

/** What `qd version` prints, and the administration reads. */
export async function versionStatus(
  enabled: boolean,
  check: ReleaseCheck,
  current = appVersion(),
): Promise<VersionStatus> {
  const out = new RecordingOutput();
  out.line(`QuizDock ${current}`);
  if (!enabled) {
    out.line('Update check off (UPDATE_CHECK=false).');
    return {
      current,
      check: 'off',
      latest: null,
      updateAvailable: false,
      checkedAt: null,
      output: out.entries,
    };
  }
  const { release, checkedAt, failed } = await check.latest(current);
  const updateAvailable = !!release && isNewer(release.version, current);
  if (failed) out.warn('GitHub did not answer: the latest version is unknown.');
  else if (!release) out.line('Latest stable: none published.');
  else {
    out.line(`Latest stable: ${release.version}`);
    if (updateAvailable) {
      if (release.announcement) out.line(release.announcement);
      out.warn(`Update available: ./quizdock upgrade ${release.version}`);
    } else if (current === 'dev') out.line('A development build: not compared.');
    else out.ok('Up to date.');
  }
  return {
    current,
    check: failed ? 'failed' : 'on',
    latest: release,
    updateAvailable,
    checkedAt,
    output: out.entries,
  };
}
