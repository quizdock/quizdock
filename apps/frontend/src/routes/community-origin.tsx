import type { CommunityCatalogueDtoEntriesItem } from '../api/generated/model';

/**
 * Where a community quiz comes from, as a person reads it: the forge and the
 * account (`github.com/alice`), and the repository under it. Read from the
 * index it is published by; its host alone when the address says no more.
 */
export function originOf(entry: Pick<CommunityCatalogueDtoEntriesItem, 'source' | 'author'>): {
  label: string;
  repository: string | null;
} {
  try {
    const url = new URL(entry.source);
    const [owner, repo] = url.pathname.split('/').filter(Boolean);
    if (url.hostname === 'github.com' && owner) {
      return { label: `github.com/${owner}`, repository: repo ? `${owner}/${repo}` : null };
    }
    return { label: url.hostname, repository: null };
  } catch {
    return { label: entry.author, repository: null };
  }
}

/**
 * A download the server makes, shown while it runs: the server says nothing of
 * its progress, so the bar slides rather than fill.
 */
export function DownloadBar({ label }: { label: string }) {
  return (
    <span className="relative z-10 flex flex-col gap-2">
      <span className="text-sm">{label}</span>
      <span
        role="progressbar"
        aria-label={label}
        className="bg-muted relative block h-1.5 overflow-hidden rounded-full"
      >
        <span className="indeterminate-bar" />
      </span>
    </span>
  );
}
