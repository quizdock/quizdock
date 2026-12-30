import { OFFICIAL_AUTHOR, OFFICIAL_COLLECTION } from '@quiz-dock/contracts';

/**
 * TEMPORARY. Before a collection's repository was part of an address, a quiz was
 * `<host>/<vendor>/<slug>` and a selection `<host>/<vendor>/selections/<slug>`. Such an address is
 * still read, wherever one was kept (an installed copy, a selection, a like, a store's index or
 * takedowns), and never written. This file is the whole of it, with what calls it: the callers of
 * its functions, `Entry.former` and `CommunityService.addressOf`.
 */
export type Kind = 'quiz' | 'selection';

/** The former address of a quiz or a selection. An index still says it, as `id`, for older servers. */
export const formerAddress = (
  { host, vendor }: { host: string; vendor: string },
  kind: Kind,
  slug: string,
): string => `${host}/${vendor}/${kind === 'selection' ? 'selections/' : ''}${slug}`;

/** The repository of an index made before it said one, read from its home page. */
export function repositoryFrom(
  { host, vendor }: { host: string; vendor: string },
  homepage: string | null | undefined,
): string | null {
  if (!homepage) return null;
  const url = new URL(homepage);
  const path = url.pathname.replace(/^\/|\/$/g, '');
  const name = path.startsWith(`${vendor}/`) ? path.slice(vendor.length + 1) : '';
  return url.host === host && /^[\w.-]+$/.test(name) ? name : null;
}

/** The project's own had one collection: told without reading any store. */
export function officialAddress(address: string, kind: Kind): string | null {
  const prefix = `${OFFICIAL_AUTHOR}/${kind === 'selection' ? 'selections/' : ''}`;
  const slug = address.startsWith(prefix) ? address.slice(prefix.length) : '';
  if (!slug || slug.includes('/')) return null;
  return `${OFFICIAL_COLLECTION}/${kind === 'selection' ? 'selections/' : ''}${slug}`;
}

/** Whether an address may be a former one: only the stores tell, an account's name may hold a `/`. */
export function maybeFormer(address: string, kind: Kind): boolean {
  const parts = address.split('/');
  return parts[0] !== 'github.com' || parts.length < (kind === 'selection' ? 5 : 4);
}
