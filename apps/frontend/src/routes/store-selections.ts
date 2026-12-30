import type { CommunityCatalogueDtoSelectionsItem } from '../api/generated/model';
import { communityOrigin, type Origin } from './community-origin';
import type { CatalogueItem } from './store-catalogue';

/**
 * A selection of the store (SPECIFICATIONS-STORE-SELECTIONS), once, with its quizzes as the store
 * shows them: null for one it does not have. `source` is its identity, which its installed copies keep.
 */
export interface StoreSelection {
  kind: 'selection';
  key: string;
  source: string;
  origins: Origin[];
  date: string | null;
  entry: CommunityCatalogueDtoSelectionsItem;
  quizzes: { source: string; item: CatalogueItem | null }[];
}

/** The selections of the community store, each once: the project's own collection first, then the first store's. */
export function selectionsOf(
  selections: CommunityCatalogueDtoSelectionsItem[],
  items: CatalogueItem[],
): StoreSelection[] {
  const bySource = new Map(items.map((item) => [item.source, item]));
  const found = new Map<string, StoreSelection>();
  for (const entry of selections) {
    const origin = communityOrigin(entry);
    if (found.has(entry.id) && origin !== 'official') continue;
    if (found.get(entry.id)?.origins[0] === 'official') continue;
    found.set(entry.id, {
      kind: 'selection',
      key: `selection:${entry.key}`,
      source: entry.id,
      origins: [origin],
      date: entry.updatedAt,
      entry,
      quizzes: entry.quizzes.map(({ id }) => ({ source: id, item: bySource.get(id) ?? null })),
    });
  }
  return [...found.values()];
}

/** The quizzes of a selection the store has. */
export const quizzesFound = (selection: StoreSelection): CatalogueItem[] =>
  selection.quizzes.flatMap(({ item }) => (item ? [item] : []));
