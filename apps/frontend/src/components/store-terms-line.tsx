import { type StoreTerms, useStoreTerms } from '@/lib/store-terms';

/**
 * What a store quiz is sorted by, in one short line (topic, difficulty, audience), and its
 * tags under it as plain text: what the search looks into, seen but not clicked.
 */
export function StoreTermsLine({ quiz }: { quiz: Partial<StoreTerms> & { tags: string[] } }) {
  const names = useStoreTerms().namesOf(quiz);
  return (
    <>
      {names.length > 0 ? <span>{names.join(' · ')}</span> : null}
      {quiz.tags.length > 0 ? <span className="break-words">{quiz.tags.join(', ')}</span> : null}
    </>
  );
}
