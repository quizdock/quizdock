// OUST deployment is intentionally English-only.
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

export type AppLang = 'en';
export type Namespace = (typeof namespaces)[number];

/** The only language shipped by the OUST deployment (read by scripts/check-locales.mjs). */
const RELEASED = ['en'] as const;
export const supportedLngs = RELEASED;

export function languageName(_tag: string, _interfaceLang: string): string {
  void _tag;
  void _interfaceLang;
  return 'English';
}

export function resolveLang(): AppLang {
  return 'en';
}

export function nativeName(_tag: string): string {
  void _tag;
  return 'English';
}
