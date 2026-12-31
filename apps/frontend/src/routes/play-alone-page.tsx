import { useParams } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { SoloCover, soloFacts } from '@/components/solo-quizzes';
import { useGameControllerSolo } from '../api/generated/games/games';
import { PlayPage } from './play-page';

/** A quiz offered on the home page, before it is played alone (SPECIFICATIONS-SOLO). */
export function PlayAlonePage() {
  const { t } = useTranslation(['auth', 'dashboard']);
  const { quizId } = useParams({ from: '/play/$quizId' });
  const { data, isLoading } = useGameControllerSolo({ query: { retry: false } });
  const quiz = data?.status === 200 ? data.data.quizzes.find((q) => q.id === quizId) : undefined;
  return (
    <PlayPage loading={isLoading} start={quiz ? { quizId } : null} gone={t('landing.play.gone')}>
      {quiz ? (
        <>
          <SoloCover
            language={quiz.language}
            coverMediaId={quiz.coverMediaId}
            className="aspect-video w-full rounded-md"
          />
          <h1 className="text-live-md font-bold">{quiz.title}</h1>
          <span className="text-muted-foreground text-sm">{soloFacts(t, quiz)}</span>
          {quiz.description ? <p className="text-sm">{quiz.description}</p> : null}
        </>
      ) : null}
    </PlayPage>
  );
}
