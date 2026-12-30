import { createHash } from 'node:crypto';

/** What a selection says, as one hash: whether its host changed it since it was installed, or published. */
export function selectionFingerprint(selection: {
  name: string;
  description: string | null;
  coverMediaId: string | null;
  items: { quizId: string; mode: string; autoStart: boolean }[];
}): string {
  const { name, description, coverMediaId, items } = selection;
  const said = [name, description, coverMediaId, items.map((i) => [i.quizId, i.mode, i.autoStart])];
  return createHash('sha256').update(JSON.stringify(said)).digest('hex');
}
