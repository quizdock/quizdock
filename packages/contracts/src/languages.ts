import { z } from 'zod';

/**
 * Everything QuizDock knows of languages, in one place: those its interface speaks, and how
 * the language of a content (a quiz, a selection) is written, compared and deduced. Their
 * names are the interface's to say (`i18n/languages.ts`): every browser knows them.
 */

/**
 * The languages the interface speaks (`APP_LANG`). A new one is a line here, and its folder
 * of translations.
 */
export const UI_LANGUAGES = [
  'en',
  'fr',
  'es',
  'zh',
  'zh-TW',
  'tr',
  'de',
  'hi',
  'it',
  'ja',
  'pl',
  'ru',
  'pt-PT',
  'pt-BR',
  'cs',
  'sv',
] as const;
export type UiLanguage = (typeof UI_LANGUAGES)[number];

/**
 * A content's language, a BCP 47 tag ("en", "zh-TW"): any there is, not only those the
 * interface speaks.
 */
export const LANGUAGE_RE = /^[a-z]{2,3}(-[A-Za-z0-9]{2,8})*$/;
export const LANGUAGE_MAX_LENGTH = 10;
export const languageSchema = z.string().trim().regex(LANGUAGE_RE).max(LANGUAGE_MAX_LENGTH);
/** The same, or '' for none chosen. */
export const languageOrNoneSchema = z
  .string()
  .regex(new RegExp(`^$|${LANGUAGE_RE.source}`))
  .max(LANGUAGE_MAX_LENGTH);
export const isLanguage = (tag: string): boolean => languageSchema.safeParse(tag).data === tag;

/** `fr-CA` → `fr`: a language without its region nor its script. */
export const baseLanguage = (tag: string): string => tag.toLowerCase().split('-')[0];

/** The one of `spoken` a tag is read in: itself, else its base (`fr-CA` → `fr`); null without. */
export function spokenAs<T extends string>(tag: string, spoken: readonly T[]): T | null {
  const lower = tag.toLowerCase();
  const base = baseLanguage(tag);
  return (
    spoken.find((lang) => lang.toLowerCase() === lower) ??
    spoken.find((lang) => lang === base) ??
    null
  );
}

/** A content in several languages, and one whose language is not said (ISO 639-2, BCP 47). */
export const SEVERAL_LANGUAGES = 'mul';
export const UNSPECIFIED_LANGUAGE = 'und';

/** The language a content is in; null when it is in several, or not said. */
export const oneLanguage = (tag: string): string | null =>
  tag === SEVERAL_LANGUAGES || tag === UNSPECIFIED_LANGUAGE ? null : tag;

/** A tag written any way (`FR`, `pt_br`), as it is kept; null when it is not one. */
export function canonicalLanguage(text: string): string | null {
  try {
    const [tag] = Intl.getCanonicalLocales(text.trim().replaceAll('_', '-'));
    return tag && isLanguage(tag) ? tag : null;
  } catch {
    return null;
  }
}

/** The language a file says: not said, when what it says is not one. */
export const readLanguage = (text: string): string =>
  canonicalLanguage(text) ?? UNSPECIFIED_LANGUAGE;

/** The script a language is read in, for `zh` and `zh-TW` not to be one. */
const scriptOf = (tag: string) => new Intl.Locale(tag).maximize().script;

/**
 * The language of contents put together (a selection's quizzes): theirs when they share it,
 * whatever their regions; several; or not said, when none says it.
 */
export function commonLanguage(tags: string[]): string {
  const said = [...new Set(tags.filter((tag) => tag !== UNSPECIFIED_LANGUAGE))];
  if (said.length === 0) return UNSPECIFIED_LANGUAGE;
  if (said.length === 1) return said[0];
  const base = baseLanguage(said[0]);
  const same = said.every(
    (tag) => oneLanguage(tag) && baseLanguage(tag) === base && scriptOf(tag) === scriptOf(said[0]),
  );
  return same ? base : SEVERAL_LANGUAGES;
}

/** Whether a content is found by a language filter: nothing says one not said is not in it. */
export const isInLanguage = (tag: string, wanted: string): boolean =>
  tag === wanted || tag === UNSPECIFIED_LANGUAGE;
