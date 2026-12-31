import { Link } from '@tanstack/react-router';
import { ChevronDown, ListChecks, SearchX } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useGameControllerSolo } from '../api/generated/games/games';
import type {
  SoloListingDtoQuizzesItem,
  SoloListingDtoSelectionsItem,
} from '../api/generated/model';
import { CoverFan } from './cover-fan';
import { HomeSection } from './home-section';
import { SOLO_ICON } from '@/lib/solo-icon';
import { mediaUrl } from '@/lib/media-url';
import { QuizPicture } from '@/components/quiz-picture';
import { EmptyState } from '@/components/ui/empty-state';
import { SearchField } from '@/components/ui/search-field';
import { fold } from '@/lib/text';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

/** A card of the list, a quiz's or a selection's. */
const SOLO_CARD =
  'group bg-card hover:border-primary focus-visible:ring-ring flex h-full overflow-hidden rounded-lg border transition-colors sm:flex-col focus-visible:ring-2 focus-visible:outline-none';

/** How many quizzes show at first, and how many more each time. */
const BATCH = 6;

/**
 * The quizzes their hosts offer to play alone, under the open lobbies of the home
 * page (`SOLO_LISTING`, SPECIFICATIONS-SOLO): each one leads to `/play/$quizId`.
 * Nothing at all while the instance lists none, or none is offered. A long list comes
 * by batches.
 */
export function SoloQuizzes() {
  const { t } = useTranslation(['auth', 'dashboard']);
  const { data } = useGameControllerSolo({ query: { retry: false } });
  const quizzes = data?.status === 200 ? data.data.quizzes : [];
  // `selections` is absent from an older server's answer, for the time of an upgrade.
  const selections = (data?.status === 200 && data.data.selections) || [];
  const [search, setSearch] = useState('');
  const total = selections.length + quizzes.length;
  const [shown, setShown] = useState(BATCH);
  if (total === 0) return null;
  const needle = fold(search);
  const lists = selections.filter((s) =>
    fold([s.name, ...s.quizzes.map((quiz) => quiz.title)].join(' ')).includes(needle),
  );
  const alone = quizzes.filter((quiz) => fold(quiz.title).includes(needle));
  const found = lists.length + alone.length;
  const left = found - shown;
  return (
    <HomeSection
      id="solo-quizzes"
      icon={SOLO_ICON}
      iconClass="text-primary"
      title={t('landing.solo.title')}
      intro={t('landing.solo.intro')}
    >
      {/* Only when they do not all show at once. */}
      {total > BATCH ? (
        <SearchField label={t('dashboard:search')} value={search} onChange={setSearch} />
      ) : null}
      {found === 0 ? <EmptyState icon={SearchX}>{t('dashboard:noMatch')}</EmptyState> : null}
      <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {lists.slice(0, shown).map((selection) => (
          <li key={selection.id}>
            <SelectionCard selection={selection} />
          </li>
        ))}
        {alone.slice(0, Math.max(0, shown - lists.length)).map((quiz) => (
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
    </HomeSection>
  );
}

/** A selection to play alone, one quiz after the other: its covers fanned out, how much it holds. */
function SelectionCard({ selection }: { selection: SoloListingDtoSelectionsItem }) {
  const { t } = useTranslation(['auth', 'dashboard']);
  const sum = (of: 'questionCount' | 'durationS') =>
    selection.quizzes.reduce((n, quiz) => n + quiz[of], 0);
  return (
    <Link
      to="/play/selection/$selectionId"
      params={{ selectionId: selection.id }}
      className={SOLO_CARD}
    >
      <CoverFan
        language={selection.language}
        coverMediaId={selection.coverMediaId}
        quizzes={selection.quizzes.slice(0, 3)}
        className="h-20 w-28 shrink-0 sm:aspect-video sm:h-auto sm:w-full"
      />
      <span className="flex min-w-0 flex-1 flex-col justify-center gap-1 px-3 py-2.5">
        <span className="truncate font-semibold">{selection.name}</span>
        <span className="text-muted-foreground text-xs">
          {t('landing.solo.quizzes', { count: selection.quizzes.length })} ·{' '}
          {soloFacts(t, { questionCount: sum('questionCount'), durationS: sum('durationS') })}
        </span>
      </span>
    </Link>
  );
}

/** One quiz to play alone: its cover, what it is, and the way in. */
function SoloCard({ quiz }: { quiz: SoloListingDtoQuizzesItem }) {
  const { t } = useTranslation(['auth', 'dashboard']);
  return (
    <Link to="/play/$quizId" params={{ quizId: quiz.id }} className={SOLO_CARD}>
      <SoloCover
        language={quiz.language}
        coverMediaId={quiz.coverMediaId}
        className="h-20 w-28 shrink-0 border-0 sm:aspect-video sm:h-auto sm:w-full"
      />
      <span className="flex min-w-0 flex-1 flex-col justify-center gap-1 px-3 py-2.5">
        <span className="truncate font-semibold">{quiz.title}</span>
        <span className="text-muted-foreground text-xs">{soloFacts(t, quiz)}</span>
      </span>
    </Link>
  );
}

/** "11 questions · ≈ 5 min", as the library says it. */
export function soloFacts(
  t: (key: string, opts?: Record<string, unknown>) => string,
  quiz: Pick<SoloListingDtoQuizzesItem, 'questionCount' | 'durationS'>,
): string {
  return [
    t('dashboard:questionCount', { count: quiz.questionCount }),
    ...(quiz.durationS
      ? [t('dashboard:duration', { n: Math.max(1, Math.round(quiz.durationS / 60)) })]
      : []),
  ].join(' · ');
}

/** The quiz's cover, or a neutral tile, as the library shows it, its language on it. */
export function SoloCover({
  language,
  coverMediaId,
  className,
}: {
  language: string;
  coverMediaId: string | null;
  className?: string;
}) {
  return (
    <QuizPicture language={language} className={cn('overflow-hidden border', className)}>
      {coverMediaId ? (
        <img
          src={mediaUrl(coverMediaId)}
          alt=""
          loading="lazy"
          className="size-full object-cover"
        />
      ) : (
        <span className="bg-muted text-muted-foreground flex size-full items-center justify-center">
          <ListChecks className="size-6" aria-hidden />
        </span>
      )}
    </QuizPicture>
  );
}
