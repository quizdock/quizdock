import type { CommunityCatalogueDtoEntriesItem, StoreEntryDto } from '../api/generated/model';
import { communityOrigin, localOrigin, type Origin } from './community-origin';

/**
 * A quiz of the store, once: from this instance or from the community store, as the list shows
 * and sorts it. `source` is its identity, which its installed copies keep.
 */
export type CatalogueItem = {
  /** Names its card: the entry it is shown from. */
  key: string;
  source: string;
  /** Where it comes from: the first is the one shown. */
  origins: Origin[];
  date: string | null;
} & (
  | { kind: 'local'; entry: StoreEntryDto }
  | { kind: 'community'; entry: CommunityCatalogueDtoEntriesItem }
);

/** A local quiz's identity: its own in the community store when it ships with the application. */
export const sourceOfLocal = (entry: Pick<StoreEntryDto, 'id' | 'canonicalId'>): string =>
  entry.canonicalId ?? `local:${entry.id}`;

/**
 * The quizzes of the hosts here, those shipped with the application and those of the community
 * store, each once. A shipped quiz also published by the QuizDock project is shown as published
 * there, unless the shipped one is known to be newer (a release ahead of the store), keeping what its shipped copy alone says of it; the shipped one stands in
 * while the community store is off or does not answer. Two stores with one quiz: the first one's.
 */
export function catalogueOf(
  local: StoreEntryDto[],
  community: CommunityCatalogueDtoEntriesItem[],
): CatalogueItem[] {
  const shipped = new Map(local.flatMap((e) => (e.canonicalId ? [[e.canonicalId, e]] : [])));
  const published = new Set(
    community.filter((e) => communityOrigin(e) === 'official').map((e) => e.id),
  );
  const items = new Map<string, CatalogueItem>();
  for (const entry of community) {
    if (items.has(entry.id)) continue;
    const origin = communityOrigin(entry);
    // Another author's store cannot stand for the project's quizzes, whatever it calls its own.
    const same = origin === 'official' ? shipped.get(entry.id) : undefined;
    if (!same && shipped.has(entry.id)) continue;
    // Nor a mirror, listed first, for the project's own collection.
    if (origin !== 'official' && published.has(entry.id)) continue;
    if (same && entry.revision !== null && same.revision > entry.revision) continue;
    items.set(entry.id, {
      kind: 'community',
      key: `community:${entry.key}`,
      source: entry.id,
      origins: same ? [origin, 'builtin'] : [origin],
      date: entry.updatedAt ?? same?.sharedAt ?? null,
      entry: same
        ? {
            ...entry,
            domain: entry.domain ?? same.domain,
            audience: entry.audience ?? same.audience,
            difficulty: entry.difficulty ?? same.difficulty,
          }
        : entry,
    });
  }
  const here = local.flatMap((entry): CatalogueItem[] => {
    const source = sourceOfLocal(entry);
    return items.has(source)
      ? []
      : [
          {
            kind: 'local',
            key: `local:${entry.id}`,
            source,
            origins: [localOrigin(entry), ...(published.has(source) ? ['official' as const] : [])],
            date: entry.sharedAt,
            entry,
          },
        ];
  });
  return [...here, ...items.values()];
}
