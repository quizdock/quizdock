import type {
  InstalledQuizDto,
  InstalledSelectionDto,
  InstalledSelectionDtoQuizzesItem,
  SelectionCopyDto,
} from '../api/generated/model';
import {
  useStoreControllerCopies,
  useStoreControllerInstalledSelections,
} from '../api/generated/store/store';
import { useRole } from '../auth/use-role';
import type { CatalogueItem } from './store-catalogue';
import { isOlder, standingOf, useInstalled } from './store-install';
import type { StoreSelection } from './store-selections';

/**
 * What becomes of one quiz of a store's selection: `kept` has a new version, which does not take
 * the place of what its host changed.
 */
export type LineState = 'installed' | 'toInstall' | 'notFound' | 'newVersion' | 'kept';

export interface SelectionLine {
  source: string;
  item: CatalogueItem | null;
  state: LineState;
  quizId?: string;
  /** The host's other selections it is in, by name. */
  alsoIn: string[];
}

/** A store's selection against what the host has of it (SPECIFICATIONS-STORE-SELECTIONS §5). */
export interface SelectionStanding {
  selection: StoreSelection;
  installed?: InstalledSelectionDto;
  lines: SelectionLine[];
  /** How many of its quizzes would join the one installed. */
  added: number;
  /** Those its author took out: they leave the selection, not the host's quizzes. */
  removed: InstalledSelectionDtoQuizzesItem[];
  /** The store holds something newer; not brought into one its host changed, but beside it. */
  newer: boolean;
}

export function selectionStandingOf(
  selection: StoreSelection,
  installed: InstalledSelectionDto | undefined,
  quizInstalled: (source: string) => InstalledQuizDto | undefined,
  /** Null until known: a new version counts once its quiz is known to be as it was installed. */
  copies: SelectionCopyDto[] | null,
): SelectionStanding {
  const held = (source: string) => installed?.quizzes.find((quiz) => quiz.source === source);
  const lines = selection.quizzes.map(({ source, item }): SelectionLine => {
    // Of several copies, the one the selection holds.
    const inside = held(source);
    const mine = inside ? { ...inside, source, own: false } : quizInstalled(source);
    if (!mine) return { source, item, state: item ? 'toInstall' : 'notFound', alsoIn: [] };
    const copy = copies?.find((c) => c.source === source);
    const newer = item !== null && standingOf(mine, item.entry).newer;
    return {
      source,
      item,
      state: !newer || !copies ? 'installed' : copy?.changed ? 'kept' : 'newVersion',
      quizId: mine.quizId,
      alsoIn: copy?.alsoIn ?? [],
    };
  });
  const added = lines.filter((l) => l.state !== 'notFound' && !held(l.source)).length;
  const older = isOlder(selection.entry.revision, installed?.revision);
  const another =
    installed !== undefined && !installed.own && installed.version !== selection.entry.version;
  return {
    selection,
    installed,
    lines,
    added: installed && !installed.own ? added : 0,
    removed:
      installed && !installed.own && !installed.changed
        ? installed.quizzes.filter((q) => !selection.quizzes.some((l) => l.source === q.source))
        : [],
    newer:
      !older &&
      (another ||
        // One its host changed differs from the store's by their own doing.
        (installed !== undefined &&
          !installed.own &&
          !installed.changed &&
          (added > 0 || lines.some((l) => l.state === 'newVersion')))),
  };
}

export function useSelectionStanding(selection: StoreSelection): SelectionStanding {
  const { isHost } = useRole();
  const quizInstalled = useInstalled();
  const { data } = useStoreControllerInstalledSelections({ query: { enabled: isHost } });
  const mine = isHost && data?.status === 200 ? data.data : [];
  const installed = mine.find((s) => s.source === selection.source);
  // Whether its host changed a quiz takes reading it whole: asked for when one has a new version.
  const newer =
    installed !== undefined &&
    selectionStandingOf(selection, installed, quizInstalled, []).lines.some(
      (line) => line.state === 'newVersion',
    );
  const copies = useStoreControllerCopies(selection.entry.key, { query: { enabled: newer } });
  const known = copies.data?.status === 200 ? copies.data.data : null;
  // Not to be read: the update itself never takes the place of a changed quiz.
  return selectionStandingOf(
    selection,
    installed,
    quizInstalled,
    newer && !copies.isError ? known : [],
  );
}
