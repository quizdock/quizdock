import { createHash } from 'node:crypto';

/** What a selection says, as one hash: whether its host changed it since it was installed, or published. */
export function selectionFingerprint(selection: {
  name: string;
  description: string | null;
  language: string | null;
  coverMediaId: string | null;
  items: { quizId: string; mode: string; autoStart: boolean }[];
}): string {
  const { name, description, language, coverMediaId, items } = selection;
  const lines = items.map((i) => [i.quizId, i.mode, i.autoStart]);
  // Its quizzes' language is none of its own: it says nothing more.
  const said = [name, description, coverMediaId, lines, ...(language ? [language] : [])];
  return createHash('sha256').update(JSON.stringify(said)).digest('hex');
}
