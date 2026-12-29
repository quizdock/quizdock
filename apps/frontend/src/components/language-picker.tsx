import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { Combobox } from '@/components/ui/combobox';
import { languageOption, languageOptions, typedLanguage } from '@/lib/quiz-languages';
import { languageName } from '@/lib/quiz-terms';
import { useQuizzesControllerList } from '../api/generated/quizzes/quizzes';
import { contentLang } from '../i18n/content-language';
import { resolveLang } from '../i18n/languages';

/**
 * A quiz's language: any there is, not only those the interface speaks. Found by its own
 * name, the reader's, or its code; the host's own languages come first. Says what a
 * language the interface does not speak changes for the participants.
 */
export function LanguagePicker({
  value,
  onChange,
}: {
  value: string;
  onChange: (language: string) => void;
}) {
  const { t, i18n } = useTranslation('editor');
  const { data } = useQuizzesControllerList();
  const options = useMemo(() => {
    const mine = (data?.data ?? []).filter((q) => q.editable !== false).map((q) => q.language);
    return languageOptions([value, i18n.language, ...mine], i18n.language);
  }, [data, value, i18n.language]);
  return (
    <div className="flex flex-col gap-1">
      <Combobox
        aria-label={t('settings.languageLabel')}
        options={options}
        value={value}
        onChange={onChange}
        fromQuery={(query, alone) => {
          const code = typedLanguage(query);
          // One without a name is more likely the start of a word, while others match it.
          const known = code && (alone || languageName(code, i18n.language) !== code);
          return known ? languageOption(code, i18n.language) : null;
        }}
        emptyText={t('language.none')}
      />
      {contentLang(value) ? null : (
        <p className="text-muted-foreground text-sm">
          {t('language.notSpoken', {
            language: languageName(value, i18n.language),
            shown: languageName(resolveLang(), i18n.language),
          })}
        </p>
      )}
    </div>
  );
}
