import type {
  LatestRelease,
  ReleaseHighlight,
  ReleaseHistory,
  ReleaseSince,
  VersionStatus,
  WhatsNew,
} from '@quiz-dock/contracts';
import { appVersion } from '../../common/app-version';
import { RecordingOutput } from '../../cli/output';

/** The releases and their notes, a hundred at most, the pre-releases among them. */
export const RELEASES_URL = 'https://api.github.com/repos/quizdock/quizdock/releases?per_page=100';
/** GitHub is asked at most once a day… */
export const CHECK_EVERY_S = 24 * 60 * 60;
/** …or an hour after it did not answer. */
export const RETRY_AFTER_S = 60 * 60;
const CACHE_KEY = 'version:releases';
const TIMEOUT_MS = 5_000;
const MAX_ITEMS = 40;
const HEADING = /^#{1,6}\s+(.*)$/;
/** An announcement is a sentence or two: past this, it is cut at a word. */
export const ANNOUNCEMENT_MAX = 280;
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

/** The items of the sections of the notes whose heading answers `title`, as written. */
export function sectionItems(body: string, title: RegExp): string[] {
  const items: string[] = [];
  let inside = false;
  for (const raw of body.split(/\r?\n/)) {
    const heading = HEADING.exec(raw);
    if (heading) {
      inside = title.test(heading[1].trim());
      continue;
    }
    const item = inside ? /^\s*[*-]\s+(.+)$/.exec(raw)?.[1].trim() : undefined;
    if (item && items.length < MAX_ITEMS) items.push(item);
  }
  return items;
}

const SECURITY = /^security\b/i;
const FIXES = /^(bug )?fix(es|ed)?\b/i;
const UPGRADING = /^upgrading\b/i;

/** Whether the notes have a *Security* section: the release fixes a vulnerability. */
export const isSecurityRelease = (body: string): boolean =>
  body.split(/\r?\n/).some((raw) => SECURITY.test(HEADING.exec(raw)?.[1].trim() ?? ''));

/** The notes from their first heading on: what comes before it is the announcement. */
export function releaseNotes(body: string): string {
  const lines = body.replace(/<!--[\s\S]*?-->/g, '').split(/\r?\n/);
  const first = lines.findIndex((raw) => HEADING.test(raw));
  // An announcement cut for its length is given whole here.
  return (first < 0 || releaseAnnouncement(body).endsWith('…') ? lines : lines.slice(first))
    .join('\n')
    .trim();
}

/**
 * A release's announcement: what its notes say before their first heading, as
 * one line of plain text. Marks of Markdown are dropped (a link keeps its text),
 * nothing is laid out, and what runs past `ANNOUNCEMENT_MAX` is cut at a word.
 */
export function releaseAnnouncement(body: string): string {
  const lines: string[] = [];
  for (const raw of body.replace(/<!--[\s\S]*?-->/g, '').split(/\r?\n/)) {
    if (HEADING.test(raw)) break;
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
    const heading = HEADING.exec(raw);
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

/** What is read once of a release's notes, for every page that shows some of them. */
export interface Release extends LatestRelease, ReleaseSince {
  announcement: string;
  highlights: ReleaseHighlight[];
  notes: string;
  isSecurity: boolean;
}

/** One of GitHub's releases, or `null` when it is not a stable one. */
export function readRelease(json: unknown): Release | null {
  const r = json as Record<string, unknown> | null;
  if (!r || r.draft === true || r.prerelease === true) return null;
  const tag = typeof r.tag_name === 'string' ? r.tag_name : '';
  if (!parse(tag) || parse(tag)!.pre) return null;
  const body = typeof r.body === 'string' ? r.body : '';
  return {
    version: tag.replace(/^v/, ''),
    publishedAt: typeof r.published_at === 'string' ? r.published_at : '',
    url: typeof r.html_url === 'string' ? r.html_url : '',
    announcement: releaseAnnouncement(body),
    security: sectionItems(body, SECURITY),
    fixes: sectionItems(body, FIXES),
    upgrading: sectionItems(body, UPGRADING),
    highlights: releaseHighlights(body),
    notes: releaseNotes(body),
    isSecurity: isSecurityRelease(body),
  };
}

interface Cached {
  /** The stable ones, newest first. */
  releases: Release[];
  checkedAt: string;
  failed?: boolean;
}

/**
 * The releases and their notes, read from GitHub at most once a day and kept in
 * Redis, so every page, every `qd` call and every replica share one answer.
 */
export class ReleaseCheck {
  constructor(
    private readonly redis: ReleaseCache,
    private readonly fetchFn: typeof fetch = fetch,
    private readonly now: () => Date = () => new Date(),
  ) {}

  async releases(current: string): Promise<Cached> {
    const kept = await this.kept();
    if (kept && !this.isBehind(kept, current)) return kept;
    const checkedAt = this.now().toISOString();
    let answer: Cached;
    try {
      const res = await this.fetchFn(RELEASES_URL, {
        headers: { accept: 'application/vnd.github+json', 'user-agent': `QuizDock/${current}` },
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const releases = ((await res.json()) as unknown[])
        .map(readRelease)
        .filter((r): r is Release => !!r)
        .sort((a, b) => (isNewer(a.version, b.version) ? -1 : 1));
      answer = { releases, checkedAt };
    } catch {
      answer = { releases: [], checkedAt, failed: true };
    }
    await this.redis
      .set(CACHE_KEY, JSON.stringify(answer), 'EX', answer.failed ? RETRY_AFTER_S : CHECK_EVERY_S)
      .catch(() => undefined);
    return answer;
  }

  private async kept(): Promise<Cached | null> {
    try {
      const kept = await this.redis.get(CACHE_KEY);
      return kept ? (JSON.parse(kept) as Cached) : null;
    } catch {
      return null; // Redis down or unreadable: asked again.
    }
  }

  /**
   * An answer from before the release that runs came out, as after an upgrade:
   * asked again without waiting for the day to end, once an hour at most.
   */
  private isBehind({ releases, checkedAt, failed }: Cached, current: string): boolean {
    const running = parse(current);
    return (
      !failed &&
      !!running &&
      !running.pre &&
      !releases.some((r) => r.version === bare(current)) &&
      this.now().getTime() - Date.parse(checkedAt) > RETRY_AFTER_S * 1000
    );
  }
}

const bare = (version: string) => version.trim().replace(/^v/, '');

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
  const { releases } = await check.releases(current);
  const running = releases.find((r) => r.version === bare(current));
  if (!running || !(running.highlights.length || running.announcement)) return null;
  const out = Date.parse(running.publishedAt);
  if (!Number.isNaN(out) && accountSince.getTime() >= out) return null;
  const { publishedAt, url, announcement, highlights } = running;
  return { version: running.version, publishedAt, url, announcement, highlights };
}

/** The notes of every stable release, for the administration's Versions page. */
export async function releaseHistory(
  enabled: boolean,
  check: ReleaseCheck,
  current = appVersion(),
): Promise<ReleaseHistory> {
  if (!enabled) return { check: 'off', releases: [] };
  const { releases, failed } = await check.releases(current);
  return {
    check: failed ? 'failed' : 'on',
    releases: releases.map(({ version, publishedAt, url, announcement, notes }) => ({
      version,
      publishedAt,
      url,
      announcement,
      notes,
      state:
        version === bare(current) ? 'installed' : isNewer(version, current) ? 'newer' : 'older',
    })),
  };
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
      since: [],
      securityUpdate: false,
      checkedAt: null,
      output: out.entries,
    };
  }
  const { releases, checkedAt, failed } = await check.releases(current);
  const release = releases.at(0);
  const since = releases.filter((r) => isNewer(r.version, current));
  const updateAvailable = since.length > 0;
  const securityUpdate = since.some((r) => r.isSecurity);
  if (failed) out.warn('GitHub did not answer: the latest version is unknown.');
  else if (!release) out.line('Latest stable: none published.');
  else {
    out.line(`Latest stable: ${release.version}`);
    if (updateAvailable) {
      if (release.announcement) out.line(release.announcement);
      if (securityUpdate) out.warn('It carries a security fix.');
      out.warn(`Update available: ./quizdock upgrade ${release.version}`);
    } else if (current === 'dev') out.line('A development build: not compared.');
    else out.ok('Up to date.');
  }
  return {
    current,
    check: failed ? 'failed' : 'on',
    latest: release
      ? {
          version: release.version,
          publishedAt: release.publishedAt,
          url: release.url,
          announcement: release.announcement,
        }
      : null,
    updateAvailable,
    since: since
      .map(({ version, security, fixes, upgrading }) => ({ version, security, fixes, upgrading }))
      .reverse(),
    securityUpdate,
    checkedAt,
    output: out.entries,
  };
}
