import { LANGUAGE_RE } from '@quiz-dock/contracts';
import type { ComboboxOption } from '@/components/ui/combobox';
import { nativeName } from '../i18n/languages';
import { languageName } from './quiz-terms';

/**
 * The languages a quiz may be offered in: ISO 639-1, the regional ones people ask for, and
 * some without a two-letter code. Not a limit: any other is taken by its code.
 */
const CODES = (
  'aa ab af ak am an ar as av ay az ba be bg bi bm bn bo br bs ca ce ch co cr cs cv cy da de dv dz ' +
  'ee el en eo es et eu fa ff fi fj fo fr fy ga gd gl gn gu gv ha he hi ho hr ht hu hy hz ia id ig ii ' +
  'ik io is it iu ja jv ka kg ki kj kk kl km kn ko kr ks ku kv kw ky la lb lg li ln lo lt lu lv mg mh ' +
  'mi mk ml mn mr ms mt my na nb nd ne ng nl nn nr nv ny oc oj om or os pa pi pl ps pt-BR pt-PT qu rm ' +
  'rn ro ru rw sa sc sd se sg si sk sl sm sn so sq sr sr-Latn ss st su sv sw ta te tg th ti tk tl tn ' +
  'to tr ts tt tw ty ug uk ur uz ve vi vo wa wo xh yi yo za zh zh-TW zu ' +
  'ast ceb chr fil fur gsw haw hsb kab mfe nds rcf scn vec yue en-GB en-US es-MX fr-CA'
).split(' ');

/** A language as the picker shows it: its own name, then what the reader calls it. */
export function languageOption(code: string, uiLanguage: string): ComboboxOption {
  const own = nativeName(code);
  const name = languageName(code, uiLanguage);
  const same = own.toLocaleLowerCase() === name.toLocaleLowerCase();
  return { value: code, label: own, hint: same ? undefined : name, keywords: `${name} ${code}` };
}

/** Every language offered, those `first` at the top, then by the reader's names for them. */
export function languageOptions(first: string[], uiLanguage: string): ComboboxOption[] {
  const top = [...new Set(first)];
  // One this browser has no name for is found by its code, not listed as one.
  const named = (code: string) =>
    languageName(code, uiLanguage) !== code || nativeName(code) !== code;
  const rest = CODES.filter((code) => !top.includes(code) && named(code)).sort((a, b) =>
    languageName(a, uiLanguage).localeCompare(languageName(b, uiLanguage), uiLanguage),
  );
  return [...top, ...rest].map((code) => languageOption(code, uiLanguage));
}

/** A code typed in the picker, for a language it does not list; null when it is not one. */
export function typedLanguage(text: string): string | null {
  try {
    const [code] = Intl.getCanonicalLocales(text.trim());
    return code && code.length <= 10 && LANGUAGE_RE.test(code) ? code : null;
  } catch {
    return null;
  }
}
