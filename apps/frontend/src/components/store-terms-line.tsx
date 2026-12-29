import { type StoreTerms, useStoreTerms } from '@/lib/store-terms';

/** What a store quiz is sorted by, in one line: "Geography · Easy · Everyone". */
export function StoreTermsLine({
  quiz,
  className,
}: {
  quiz: Partial<StoreTerms>;
  className?: string;
}) {
  const names = useStoreTerms().namesOf(quiz);
  return names.length > 0 ? <span className={className}>{names.join(' · ')}</span> : null;
}

/** A quiz's tags as plain text: what the search looks into, seen but not clicked. */
export const tagWords = (tags: string[]) => tags.map((tag) => `#${tag}`).join(' ');
