import { ListOrdered } from 'lucide-react';
import type { ReactNode } from 'react';
import { mediaUrl } from '@/lib/media-url';
import { cn } from '@/lib/utils';
import { QuizPicture } from './quiz-picture';

/**
 * Where each of the three sits, as a hand of cards: all from the same place, turning
 * on a pivot under them, the first in front. The card's hover spreads them a little
 * further and lifts the first (only where motion is welcome).
 */
const PLACES = [
  'z-20 group-hover:-translate-y-[6%]',
  'z-10 -rotate-[10deg] group-hover:-rotate-[16deg]',
  'z-0 rotate-[10deg] group-hover:rotate-[16deg]',
] as const;

/** Up to three quizzes fanned out, their pictures given; a neutral tile when there is none. */
export function Fan({
  quizzes,
  className,
}: {
  quizzes: { id: string; picture: ReactNode }[];
  className?: string;
}) {
  return (
    <span className={cn('bg-muted/40 relative block aspect-video overflow-hidden', className)}>
      {quizzes.length === 0 ? (
        <span className="text-muted-foreground flex size-full items-center justify-center">
          <ListOrdered className="size-6" aria-hidden />
        </span>
      ) : (
        quizzes.map((quiz, i) => (
          <span
            key={quiz.id}
            className={cn(
              'absolute block top-[22%] left-[22%] w-[56%] origin-[50%_250%] overflow-hidden rounded-sm border shadow-sm',
              'motion-safe:transition-transform motion-safe:duration-300 motion-safe:ease-out',
              // Alone, it stands in the middle; with others, they fan out behind it.
              quizzes.length === 1 ? PLACES[0] : PLACES[i],
            )}
          >
            {quiz.picture}
          </span>
        ))
      )}
    </span>
  );
}

/** A quiz's cover, filling its frame, or a neutral tile. */
export function Cover({ coverMediaId }: { coverMediaId: string | null }) {
  return coverMediaId ? (
    <img src={mediaUrl(coverMediaId)} alt="" loading="lazy" className="size-full object-cover" />
  ) : (
    <span className="bg-muted text-muted-foreground flex size-full items-center justify-center">
      <ListOrdered className="size-4" aria-hidden />
    </span>
  );
}

/** The picture a selection's owner or author chose for it, in the place of its fan. */
export function OwnPicture({ mediaId, className }: { mediaId: string; className?: string }) {
  return (
    <span className={cn('bg-muted relative block aspect-video overflow-hidden', className)}>
      <Cover coverMediaId={mediaId} />
    </span>
  );
}

/** A selection's picture for a visitor, who reads no quiz: its own, else the covers of its first ones. */
export function CoverFan({
  language,
  coverMediaId = null,
  quizzes,
  className,
}: {
  language: string;
  coverMediaId?: string | null;
  quizzes: { id: string; coverMediaId: string | null }[];
  className?: string;
}) {
  return (
    <QuizPicture language={language} className={cn('overflow-hidden', className)}>
      {coverMediaId ? (
        <OwnPicture mediaId={coverMediaId} className="size-full" />
      ) : (
        <Fan
          className="size-full"
          quizzes={quizzes.map(({ id, coverMediaId }) => ({
            id,
            picture: (
              <span className="block aspect-video">
                <Cover coverMediaId={coverMediaId} />
              </span>
            ),
          }))}
        />
      )}
    </QuizPicture>
  );
}
