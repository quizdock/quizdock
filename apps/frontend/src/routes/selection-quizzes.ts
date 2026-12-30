import type { SelectionPublicationDtoQuizzesItem } from '../api/generated/model';

export type Quiz = SelectionPublicationDtoQuizzesItem;
/** For a quiz changed since it was installed: the version the selection names. */
export type Version = 'store' | 'own';

export interface Settled {
  /** Changed since it was installed: which version is asked. */
  edited: boolean;
  /** The one the selection names; undefined until it is chosen. */
  version: Version | undefined;
  /** What is left to do before a store knows it; null = nothing. */
  todo: 'choose' | 'theirs' | 'not_ready' | 'complete' | 'file' | null;
  /** Its owner's, not in this server's store yet: published there with the selection. */
  withIt: boolean;
}

/** Whether a quiz of a selection can be named in the stores it goes to (SPECIFICATIONS-STORE-SELECTIONS §6). */
export function settle(
  quiz: Quiz,
  chosen: Version | undefined,
  goal: { local: boolean; community: boolean },
): Settled {
  const edited = quiz.store !== null && quiz.changed;
  const version =
    quiz.store && !quiz.changed
      ? 'store'
      : edited
        ? (chosen ?? (quiz.slug || quiz.here ? 'own' : undefined))
        : 'own';
  if (version !== 'own') return { edited, version, todo: version ? null : 'choose', withIt: false };
  const missingHere = goal.local && !quiz.here;
  const missingThere = goal.community && !quiz.slug;
  const settled = { edited, version, withIt: missingHere && quiz.own };
  if (!missingHere && !missingThere) return { ...settled, todo: null };
  // Another host's is theirs alone to publish.
  if (!quiz.own) return { ...settled, todo: 'theirs' };
  if (quiz.missing.includes('not_ready')) return { ...settled, todo: 'not_ready' };
  if (quiz.missing.length > 0) return { ...settled, todo: 'complete' };
  return { ...settled, todo: missingThere ? 'file' : null };
}
