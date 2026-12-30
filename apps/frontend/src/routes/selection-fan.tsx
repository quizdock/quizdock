import { Cover, Fan, OwnPicture } from '@/components/cover-fan';
import { QuizPicture } from '@/components/quiz-picture';
import { cn } from '@/lib/utils';
import type { SelectionDtoPreviewItem } from '../api/generated/model';
import { QuizFirstStep } from './quiz-first-step';

/**
 * A selection's picture: its own, else its first quizzes fanned out, each as its first step shows
 * it, the first in front — what it holds at a glance, as a quiz's card shows its first
 * step. An empty one is a neutral tile of the same size.
 */
export function SelectionFan({
  coverMediaId,
  preview,
  className,
}: {
  coverMediaId: string | null;
  preview: SelectionDtoPreviewItem[];
  className?: string;
}) {
  if (coverMediaId) return <OwnPicture mediaId={coverMediaId} className={className} />;
  return (
    <Fan
      className={className}
      quizzes={preview.map((q) => ({
        id: q.quizId,
        language: q.language,
        picture: (
          <QuizFirstStep
            quizId={q.quizId}
            hasCover={!!q.coverMediaId}
            fallback={<Cover coverMediaId={q.coverMediaId} />}
          />
        ),
      }))}
    />
  );
}

/** One quiz of a selection, small, as its first step shows it: a line's thumbnail. */
export function QuizThumb({
  quizId,
  language,
  coverMediaId,
  className,
}: {
  quizId: string;
  language: string;
  coverMediaId: string | null;
  className?: string;
}) {
  return (
    <QuizPicture language={language} className={cn('overflow-hidden rounded-sm border', className)}>
      <QuizFirstStep
        quizId={quizId}
        hasCover={!!coverMediaId}
        fallback={<Cover coverMediaId={coverMediaId} />}
      />
    </QuizPicture>
  );
}
