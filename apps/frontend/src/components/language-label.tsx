import { SEVERAL_LANGUAGES, UNSPECIFIED_LANGUAGE } from '@quiz-dock/contracts';
import { Languages } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { nativeName } from '@/i18n/languages';

/**
 * The language of a quiz or a selection, wherever one is shown: in its own words (« Français »)
 * or, `short`, by its code (FR); « Multilingual », or its icon, for several; and nothing at all
 * when it is not said. `before`: what sets it apart from the text it follows.
 */
export function LanguageLabel({
  language,
  short = false,
  before,
}: {
  language: string;
  short?: boolean;
  before?: string;
}) {
  useTranslation('common'); // drawn again when the interface changes language
  if (language === UNSPECIFIED_LANGUAGE) return null;
  const name = nativeName(language);
  return (
    <>
      {before}
      {!short ? (
        name
      ) : language === SEVERAL_LANGUAGES ? (
        <Languages role="img" aria-label={name} className="inline size-[1.15em] align-[-0.2em]" />
      ) : (
        <span title={name}>{language.toUpperCase()}</span>
      )}
    </>
  );
}
