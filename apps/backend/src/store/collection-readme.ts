import { strToU8 } from 'fflate';

export const README = 'README.md';

/**
 * What a folder of a collection says on its forge, where the store's *Source* leads: its title, its
 * description, a selection's quizzes in order. Only its author's words, so in their language. It
 * also keeps the file from holding a single entry, which macOS unzips without its folder.
 */
export function collectionReadme(said: {
  title: string;
  description?: string | null;
  quizzes?: string[];
}): Uint8Array {
  const parts = [`# ${said.title}`];
  if (said.description?.trim()) parts.push(said.description.trim());
  if (said.quizzes?.length) parts.push(said.quizzes.map((t, i) => `${i + 1}. ${t}`).join('\n'));
  return strToU8(`${parts.join('\n\n')}\n`);
}
