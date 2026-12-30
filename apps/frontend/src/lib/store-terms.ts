import {
  QUIZ_AUDIENCES,
  QUIZ_DIFFICULTIES,
  QUIZ_DOMAINS,
  type QuizAudience,
  type QuizDifficulty,
  type QuizDomain,
  audienceOf,
  difficultyOf,
  domainOf,
} from '@quiz-dock/contracts';
import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';

/** What a store sorts a quiz by. */
export interface StoreTerms {
  domain: string | null;
  audience: string | null;
  difficulty: string | null;
}

/** The categories, audiences and difficulties by their names, in the reader's language. */
export function useStoreTerms() {
  const { t, i18n } = useTranslation('store');
  return useMemo(() => {
    const category = (code: QuizDomain) => t(`category.${code}`);
    const audience = (code: QuizAudience) => t(`audience.${code}`);
    const difficulty = (code: QuizDifficulty) => t(`difficulty.${code}`);
    return {
      /** By name; the catch-all last, wherever its name would sort. */
      categories: QUIZ_DOMAINS.map((code) => ({ code, name: category(code) })).sort(
        (a, b) =>
          Number(a.code === 'other') - Number(b.code === 'other') ||
          a.name.localeCompare(b.name, i18n.language),
      ),
      audiences: QUIZ_AUDIENCES.map((code) => ({ code, name: audience(code) })),
      difficulties: QUIZ_DIFFICULTIES.map((code) => ({ code, name: difficulty(code) })),
      /** A quiz's category by its name, for a search. */
      categoryOf: (quiz: Partial<StoreTerms>) => {
        const code = domainOf(quiz.domain);
        return code ? category(code) : '';
      },
      /** Those a quiz has, category, difficulty, audience; a value not in its list reads as the catch-all or nothing. */
      namesOf: (quiz: Partial<StoreTerms>): string[] => {
        const [d, a, l] = [
          domainOf(quiz.domain),
          audienceOf(quiz.audience),
          difficultyOf(quiz.difficulty),
        ];
        return [
          ...(d ? [category(d)] : []),
          ...(l ? [difficulty(l)] : []),
          ...(a ? [audience(a)] : []),
        ];
      },
    };
  }, [t, i18n.language]);
}
