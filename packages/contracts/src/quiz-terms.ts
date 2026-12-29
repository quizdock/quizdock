// ─── Terms a quiz travels under ────────────────────────────────────────────

/**
 * Licences an author can put on a quiz (SPDX identifiers). The same three for
 * the internal store (#39) and the community store (#21): whatever is chosen
 * can always be published, and all three allow reuse.
 */
export const QUIZ_LICENSES = ['CC0-1.0', 'CC-BY-4.0', 'CC-BY-SA-4.0'] as const;
export type QuizLicense = (typeof QUIZ_LICENSES)[number];

export function isQuizLicense(value: string | null | undefined): value is QuizLicense {
  return (QUIZ_LICENSES as readonly string[]).includes(value ?? '');
}

/** A tag: kebab-case, like the quiz slug. */
export const TAG_RE = /^[a-z0-9]+(-[a-z0-9]+)*$/;
export const TAG_MAX_LENGTH = 30;
/** Tags a quiz may hold: older ones kept five. */
export const QUIZ_MAX_TAGS = 5;
/** Tags an author may give: the topic sorts the store, tags only help a search. */
export const QUIZ_TAGS_TO_GIVE = 3;

/**
 * What a quiz is about: a closed list of codes, each shown in the reader's language, so
 * that one subject is one entry of the store's filter whatever the quiz's language. The
 * quiz's `domain`; `other` always comes last, also standing for a value not in the list.
 */
export const QUIZ_DOMAINS = [
  'general',
  'geography',
  'history',
  'science',
  'nature',
  'mathematics',
  'languages',
  'literature',
  'arts',
  'music',
  'screen',
  'sport',
  'food',
  'technology',
  'society',
  'work',
  'other',
] as const;
export type QuizDomain = (typeof QUIZ_DOMAINS)[number];

/** Whom a quiz is for. */
export const QUIZ_AUDIENCES = ['everyone', 'children', 'teenagers', 'adults'] as const;
export type QuizAudience = (typeof QUIZ_AUDIENCES)[number];

export const QUIZ_DIFFICULTIES = ['easy', 'medium', 'hard'] as const;
export type QuizDifficulty = (typeof QUIZ_DIFFICULTIES)[number];

const oneOf = <T extends string>(list: readonly T[], value: string | null | undefined): T | null =>
  (list as readonly string[]).includes(value ?? '') ? (value as T) : null;

/** A stored or read `domain` as it is shown: a value not in the list is `other`, never rewritten. */
export const domainOf = (value: string | null | undefined): QuizDomain | null =>
  value ? (oneOf(QUIZ_DOMAINS, value) ?? 'other') : null;
/** A read audience or difficulty; one not in its list says nothing. */
export const audienceOf = (value: string | null | undefined) => oneOf(QUIZ_AUDIENCES, value);
export const difficultyOf = (value: string | null | undefined) => oneOf(QUIZ_DIFFICULTIES, value);

/** What a store asks of a quiz, and it lacks. The language is always there. */
export function storeDetailsMissing(quiz: {
  license: string | null;
  domain: string | null;
  audience: string | null;
  difficulty: string | null;
}): ('license' | 'domain' | 'audience' | 'difficulty')[] {
  return [
    ...(isQuizLicense(quiz.license) ? [] : ['license' as const]),
    ...(oneOf(QUIZ_DOMAINS, quiz.domain) ? [] : ['domain' as const]),
    ...(audienceOf(quiz.audience) ? [] : ['audience' as const]),
    ...(difficultyOf(quiz.difficulty) ? [] : ['difficulty' as const]),
  ];
}
/** A quiz slug: kebab-case like a tag, longer. */
export const SLUG_MAX_LENGTH = 60;

/** What an author typed, as a kebab-case name ("Pop Culture " → "pop-culture"); '' when nothing is left. */
export function toSlug(text: string, maxLength = SLUG_MAX_LENGTH): string {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, maxLength)
    .replace(/-+$/, '');
}

/** What an author typed, as a tag. */
export function toTag(text: string): string {
  return toSlug(text, TAG_MAX_LENGTH);
}

/**
 * A quiz's language, a BCP 47 tag ("en", "zh-TW"). A quiz is monolingual; the
 * settings offer the common ones below, and an imported quiz may carry another.
 */
export const LANGUAGE_RE = /^[a-z]{2,3}(-[A-Za-z0-9]{2,8})*$/;
export const QUIZ_LANGUAGES = [
  'en',
  'fr',
  'es',
  'de',
  'it',
  'pt',
  'pt-PT',
  'pt-BR',
  'nl',
  'pl',
  'cs',
  'sv',
  'zh',
  'zh-TW',
  'tr',
  'ja',
  'ko',
  'ar',
  'hi',
  'ru',
] as const;
