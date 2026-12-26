import i18n from '../i18n';

/**
 * A translated text as Testing Library compares it: runs of whitespace, the
 * no-break spaces a translator puts before a colon included, count as one space.
 * Translations are written on Weblate, so a test asks for the key, not the words.
 */
export function shown(key: string, options?: Record<string, unknown>): string {
  return String(i18n.t(key, options)).replace(/\s+/g, ' ').trim();
}
