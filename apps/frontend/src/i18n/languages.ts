// The languages and namespaces, apart from `index.ts`: importing them does not
// initialise i18next again.

import {
  SEVERAL_LANGUAGES,
  UI_LANGUAGES,
  UNSPECIFIED_LANGUAGE,
  type UiLanguage,
} from '@quiz-dock/contracts';
import i18next from 'i18next';
import { appConfig } from '../config';

/** The namespaces, one file each per language. */
export const namespaces = [
  'common',
  'dashboard',
  'editor',
  'live',
  'join',
  'sessions',
  'store',
  'themes',
  'selections',
  'auth',
  'errors',
  'validation',
  'admin',
] as const;

/** A language the interface is released in. */
export type AppLang = UiLanguage;

/**
 * A translation staging (built with `VITE_LOCALES_IN_PROGRESS=all`) offers too the
 * locales still being translated — a folder under `locales/` not released yet — so
 * that their translators see their work; their missing keys fall back on English.
 * Any other build offers the released ones only.
 */
const IN_PROGRESS =
  import.meta.env.VITE_LOCALES_IN_PROGRESS === 'all'
    ? Object.keys(import.meta.glob('./locales/*/common.json'))
        .map((path) => path.split('/')[2])
        .filter((tag) => !(UI_LANGUAGES as readonly string[]).includes(tag))
    : [];

/** The languages offered: the released ones, and on a staging those in progress. */
export const supportedLngs = [...UI_LANGUAGES, ...IN_PROGRESS] as readonly AppLang[];
export type Namespace = (typeof namespaces)[number];

/** What is said, in the interface's words, of a content in no single language; null of any other. */
function noSingleLanguage(tag: string): string | null {
  if (tag === SEVERAL_LANGUAGES) return i18next.t('common:language.several');
  if (tag === UNSPECIFIED_LANGUAGE) return i18next.t('common:language.unspecified');
  return null;
}

/** A language's name in the interface's language (`fr` → "French" in English), for a menu. */
export function languageName(tag: string, interfaceLang: string): string {
  const other = noSingleLanguage(tag);
  if (other) return other;
  try {
    return new Intl.DisplayNames([interfaceLang], { type: 'language' }).of(tag) ?? tag;
  } catch {
    return tag; // not a tag Intl knows
  }
}

const DEFAULT_LANG: AppLang = 'en';

/**
 * Langue de l'instance : valeur d'`APP_LANG` (via `appConfig.lang`) si supportée,
 * sinon repli `en`. **En test, on épingle `en`** : l'anglais ne change que dans ce dépôt,
 * alors que Weblate réécrit les autres langues sans passer par les tests.
 */
export function resolveLang(): AppLang {
  if (import.meta.env.MODE === 'test') return 'en';
  const configured = appConfig.lang;
  return (supportedLngs as readonly string[]).includes(configured)
    ? (configured as AppLang)
    : DEFAULT_LANG;
}

/** The two Chinese scripts, as their readers name them: the region would say less. */
const NATIVE: Partial<Record<string, string>> = { zh: '中文（简体）', 'zh-TW': '中文（繁體）' };

/**
 * A language in its own words (`fr` → Français), for a language menu: one finds one's
 * own in a list one cannot read.
 */
export function nativeName(tag: string): string {
  const other = noSingleLanguage(tag);
  if (other) return other;
  const own = NATIVE[tag] ?? languageName(tag, tag);
  // A quiz may be in any language: one Intl does not know is said by its tag.
  if (own === tag) return tag;
  return own.charAt(0).toLocaleUpperCase(tag) + own.slice(1);
}
