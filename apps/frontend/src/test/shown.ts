import i18n from '../i18n';

/**
 * A translated text as Testing Library compares it: runs of whitespace, the
 * no-break spaces a translator puts before a colon included, count as one space.
 * Tests run in English, whose words may be written as they are; this is for the text
 * too long to repeat, or another language's: those are Weblate's to change.
 */
export function shown(key: string, options?: Record<string, unknown>): string {
  return String(i18n.t(key, options)).replace(/\s+/g, ' ').trim();
}

/**
 * The same text as a pattern, for one shown inside a longer text, or whose values the
 * test does not all give: a value left out matches anything.
 */
export function shownLike(key: string, values: Record<string, unknown> = {}): RegExp {
  const literal = (text: string) =>
    text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s+');
  const parts = shown(key, { ...values, skipInterpolation: true }).split(/\{\{(\w+)\}\}/);
  return new RegExp(
    parts
      .map((part, i) => {
        if (i % 2 === 0) return literal(part);
        return part in values ? literal(String(values[part])) : '.+';
      })
      .join(''),
  );
}
