import { Link } from '@tanstack/react-router';
import { ChevronDown, ListChecks, Play, UserRound } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useGameControllerSolo } from '../api/generated/games/games';
import type { SoloListingDtoQuizzesItem } from '../api/generated/model';
import { mediaUrl } from '@/lib/media-url';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

/** How many quizzes show at first, and how many more each time. */
const BATCH = 6;

/**
 * The quizzes their hosts offer to play alone, under the open lobbies of the home
 * page (`SOLO_LISTING`, SPECIFICATIONS-SOLO): each one leads to `/play/$quizId`.
 * Nothing at all while the instance lists none, or none is offered. A long list comes
 * by batches and scrolls in its own frame, for the page around it to stay in reach.
 */
export function SoloQuizzes() {
  const { t } = useTranslation(['auth', 'dashboard']);
  const { data } = useGameControllerSolo({ query: { retry: false } });
  const quizzes = data?.status === 200 ? data.data.quizzes : [];
  const [shown, setShown] = useState(BATCH);
  if (quizzes.length === 0) return null;
  const left = quizzes.length - shown;
  return (
    <section
      className="content-md flex w-full flex-col gap-3 text-left"
      aria-labelledby="solo-quizzes"
    >
      <div className="flex flex-col gap-1">
        <h2 id="solo-quizzes" className="flex items-center gap-2 text-lg font-semibold">
          <UserRound className="text-primary size-5" aria-hidden />
          {t('landing.solo.title')}
        </h2>
        <p className="text-muted-foreground text-sm">{t('landing.solo.intro')}</p>
      </div>
      {/* The margin and padding keep a card's focus ring whole inside the frame. */}
      <ul className="-m-1 grid max-h-[60dvh] gap-3 overflow-y-auto p-1 sm:grid-cols-2">
        {quizzes.slice(0, shown).map((quiz) => (
          <li key={quiz.id}>
            <SoloCard quiz={quiz} />
          </li>
        ))}
      </ul>
      {left > 0 ? (
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="self-center"
          onClick={() => setShown(shown + BATCH)}
        >
          <ChevronDown className="size-4" />
          {t('landing.solo.more', { left })}
        </Button>
      ) : null}
    </section>
  );
}

/** One quiz to play alone: its cover, what it is, and the way in. */
function SoloCard({ quiz }: { quiz: SoloListingDtoQuizzesItem }) {
  const { t } = useTranslation(['auth', 'dashboard']);
  return (
    <Link
      to="/play/$quizId"
      params={{ quizId: quiz.id }}
      className="bg-card hover:border-primary focus-visible:ring-ring flex h-full gap-3 rounded-lg border p-3 transition-colors focus-visible:ring-2 focus-visible:outline-none"
    >
      <SoloCover coverMediaId={quiz.coverMediaId} className="h-16 w-28 shrink-0 rounded-md" />
      <span className="flex min-w-0 flex-1 flex-col gap-1">
        <span className="truncate font-semibold">{quiz.title}</span>
        <span className="text-muted-foreground text-xs">{soloFacts(t, quiz)}</span>
        <span className="text-link mt-auto flex items-center gap-1.5 text-sm font-semibold">
          <Play className="size-3.5 fill-current" aria-hidden />
          {t('landing.solo.play')}
        </span>
      </span>
    </Link>
  );
}

/** "11 questions · ≈ 5 min · EN", as the library says it. */
export function soloFacts(
  t: (key: string, opts?: Record<string, unknown>) => string,
  quiz: Pick<SoloListingDtoQuizzesItem, 'questionCount' | 'durationS' | 'language'>,
): string {
  return [
    t('dashboard:questionCount', { count: quiz.questionCount }),
    ...(quiz.durationS
      ? [t('dashboard:duration', { n: Math.max(1, Math.round(quiz.durationS / 60)) })]
      : []),
    quiz.language.toUpperCase(),
  ].join(' · ');
}

/** The quiz's cover, or a neutral tile, as the library shows it. */
export function SoloCover({
  coverMediaId,
  className,
}: {
  coverMediaId: string | null;
  className?: string;
}) {
  return coverMediaId ? (
    <img
      src={mediaUrl(coverMediaId)}
      alt=""
      loading="lazy"
      className={cn('border object-cover', className)}
    />
  ) : (
    <span
      className={cn(
        'bg-muted text-muted-foreground flex items-center justify-center border',
        className,
      )}
    >
      <ListChecks className="size-6" aria-hidden />
    </span>
  );
}
