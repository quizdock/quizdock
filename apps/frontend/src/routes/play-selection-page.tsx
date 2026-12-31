import { useParams } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { QuizLine } from '@/components/quiz-line';
import type { RunQuiz } from '@/lib/solo-run';
import { useGameControllerSolo } from '../api/generated/games/games';
import { useSelectionsControllerGet } from '../api/generated/selections/selections';
import { useRole } from '../auth/use-role';
import { PlayPage } from './play-page';

/**
 * A selection, before it is played alone (SPECIFICATIONS-SOLO §1.2): its quizzes in their order, the
 * first one started by **Play**. Offered on the home page, or one of the host's own, offered or not.
 */
export function PlaySelectionPage() {
  const { t } = useTranslation(['auth', 'dashboard']);
  const { selectionId } = useParams({ from: '/play/selection/$selectionId' });
  const { isHost } = useRole();
  const listing = useGameControllerSolo({ query: { retry: false } });
  const offered =
    listing.data?.status === 200
      ? listing.data.data.selections.find((s) => s.id === selectionId)
      : undefined;
  const own = useSelectionsControllerGet(selectionId, {
    query: { enabled: isHost && !listing.isLoading && !offered, retry: false },
  });
  const mine = own.data?.status === 200 ? own.data.data : undefined;
  const selection: { name: string; description: string | null; quizzes: RunQuiz[] } | undefined =
    offered ??
    (mine && {
      name: mine.name,
      description: mine.description,
      quizzes: mine.items
        .filter((item) => item.unplayable === null)
        .map(({ quizId, ...quiz }) => ({ ...quiz, id: quizId })),
    });
  const quizzes = selection?.quizzes ?? [];
  return (
    <PlayPage
      loading={listing.isLoading || (isHost && !offered && own.isLoading)}
      start={
        selection && quizzes.length > 0
          ? {
              quizId: quizzes[0].id,
              run: { selectionId, name: selection.name, quizzes, scores: [] },
            }
          : null
      }
      gone={t('landing.play.selectionGone')}
    >
      <h1 className="text-live-md font-bold">{selection?.name}</h1>
      <span className="text-muted-foreground text-sm">
        {t('landing.solo.quizzes', { count: quizzes.length })} ·{' '}
        {t('dashboard:questionCount', { count: quizzes.reduce((n, q) => n + q.questionCount, 0) })}
      </span>
      {selection?.description ? <p className="text-sm">{selection.description}</p> : null}
      <ol className="flex w-full flex-col gap-2 text-left">
        {quizzes.map((quiz, i) => (
          <li key={quiz.id}>
            <QuizLine quiz={quiz}>
              <span className="text-muted-foreground px-1 tabular-nums">{i + 1}</span>
            </QuizLine>
          </li>
        ))}
      </ol>
    </PlayPage>
  );
}
