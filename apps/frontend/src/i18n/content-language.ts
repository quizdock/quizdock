import i18next from 'i18next';
import { useTranslation } from 'react-i18next';
import { type AppLang, type Namespace } from './languages';

const files = import.meta.glob<{ default: Record<string, unknown> }>('./locales/en/*.json');

/** OUST quizzes and every audience screen use English, regardless of source metadata. */
export function contentLang(_tag: string): AppLang {
  void _tag;
  return 'en';
}

/** Only the English dictionary is available in this deployment. */
export async function loadNamespace(_lang: AppLang, ns: Namespace): Promise<void> {
  if (i18next.hasResourceBundle('en', ns)) return;
  const { default: bundle } = await files[`./locales/en/${ns}.json`]();
  i18next.addResourceBundle('en', ns, bundle, true, true);
}

export function useContentT(_language: string | undefined, ns: Namespace) {
  void _language;
  const { t } = useTranslation(ns);
  return t;
}
