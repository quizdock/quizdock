import type { QuizSnapshot } from './game.types';

/**
 * The version of a game's frozen snapshot (SPECIFICATIONS-STEP-MODEL §7). A snapshot
 * outlives the release that wrote it: archived with its session for the history, kept
 * in Redis by a game in progress across a deploy. One written before the field existed
 * is version 1.
 */
export const SNAPSHOT_VERSION = 1;

type Stored = Record<string, unknown>;

/**
 * `UPCASTERS[n]` brings a snapshot of version n to version n + 1, in a copy: nothing
 * stored is rewritten. None yet: version 1 is the only shape there has been.
 */
const UPCASTERS: Record<number, (snapshot: Stored) => Stored> = {};

/**
 * A stored snapshot brought to the current shape, version by version; null when
 * nothing was stored. One from a later release (after a rollback) is read as it is.
 */
function upcast(stored: unknown): Stored | null {
  if (typeof stored !== 'object' || stored === null || Array.isArray(stored)) return null;
  let snapshot = stored as Stored;
  let version = typeof snapshot.version === 'number' ? snapshot.version : 1;
  while (version < SNAPSHOT_VERSION) {
    snapshot = { ...UPCASTERS[version](snapshot), version: version + 1 };
    version += 1;
  }
  return snapshot;
}

/** The snapshot of a game in progress, as Redis keeps it. */
export function readSnapshot(stored: unknown): QuizSnapshot | null {
  return upcast(stored) as QuizSnapshot | null;
}

/** An answer's label in an archived question: its words, or its picture's description. */
export interface ArchivedOption {
  id: string;
  text: string | null;
  media?: { alt?: string | null } | null;
}

/**
 * What the history reads of an archived snapshot, and nothing else: a session keeps
 * the snapshot of the release that played it, whose other fields came and went.
 */
export interface ArchivedSnapshot {
  title?: string;
  questions?: ArchivedQuestion[];
}

export interface ArchivedQuestion {
  orderIndex: number;
  prompt: string;
  type: string;
  options?: ArchivedOption[];
  /** What it was answered by: the names a match's pairs are made of. */
  interaction?: { choices?: { id: string; text: string }[] };
}

/** The snapshot archived with a session; empty when the session kept none. */
export function readArchivedSnapshot(stored: unknown): ArchivedSnapshot {
  return (upcast(stored) ?? {}) as ArchivedSnapshot;
}
