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
