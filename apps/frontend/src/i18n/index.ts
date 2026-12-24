import i18next from 'i18next';
import { initReactI18next } from 'react-i18next';
import { type AppLang, namespaces, resolveLang, supportedLngs } from './languages';

export { namespaces, resolveLang, supportedLngs, type AppLang, type Namespace } from './languages';

const DEFAULT_LANG: AppLang = 'en';
export const defaultNS = 'common';
const files = import.meta.glob<{ default: Record<string, unknown> }>('./locales/en/*.json');

void i18next.use(initReactI18next).init({
  resources: {},
  lng: DEFAULT_LANG,
  fallbackLng: DEFAULT_LANG,
  supportedLngs: ['en'],
  load: 'currentOnly',
  defaultNS,
  ns: [...namespaces],
  interpolation: { escapeValue: false },
  react: { useSuspense: false },
});

if (typeof document !== 'undefined') {
  document.documentElement.lang = 'en';
  document.documentElement.dir = 'ltr';
}

/** Load the English interface dictionaries before the first render. */
export async function loadLanguages(): Promise<void> {
  await Promise.all(namespaces.map(async (ns) => {
    const { default: bundle } = await files[`./locales/en/${ns}.json`]();
    i18next.addResourceBundle('en', ns, bundle, true, true);
  }));
}

export default i18next;
