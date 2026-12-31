import { Link } from '@tanstack/react-router';
import { Play, RotateCcw } from 'lucide-react';
import { Trans, useTranslation } from 'react-i18next';
import { QuizLine } from '@/components/quiz-line';
import { Button, buttonVariants } from '@/components/ui/button';
import type { SoloRun } from '@/lib/solo-run';
import { cn } from '@/lib/utils';

/**
 * The end of a quiz in a selection played alone: its score, then the next quiz when the player
 * is ready; after the last one, the total and each quiz's score.
 */
export function SoloRunEnd({
  run,
  score,
  busy,
  error,
  home,
  onNext,
  onAgain,
}: {
  run: SoloRun;
  /** Of the quiz just over. */
  score: number;
  busy: boolean;
  error: string | null;
  home: '/' | '/selections';
  onNext: () => void;
  onAgain: () => void;
}) {
  const { t } = useTranslation('live');
  const at = run.scores.length;
  const total = run.quizzes.length;
  const next = run.quizzes[at + 1];
  const scores = [...run.scores, score];
  const points = next ? score : scores.reduce((sum, one) => sum + one, 0);
  return (
    <div className="flex w-full flex-1 flex-col items-center gap-3">
      <p className="text-muted-foreground flex w-full flex-col items-center gap-2 text-sm">
        <span className="flex w-full max-w-48 gap-1.5" aria-hidden>
          {run.quizzes.map((quiz, i) => (
            <span
              key={quiz.id}
              className={cn('h-1.5 flex-1 rounded-full', i <= at ? 'bg-main-action' : 'bg-muted')}
            />
          ))}
        </span>
        {t('player.solo.progress', { n: at + 1, total })}
      </p>
      <h2 className="text-live-md font-bold">
        {next ? run.quizzes[at].title : t('player.solo.selectionDone')}
      </h2>
      {next ? null : <p className="text-muted-foreground text-sm">{run.name}</p>}
      <p className="text-lg">
        <Trans
          t={t}
          i18nKey={next ? 'player.solo.score' : 'player.solo.total'}
          values={{ score: points }}
          components={{ b: <span className="font-semibold tabular-nums" /> }}
        />
      </p>
      {next ? (
        <div className="mt-2 flex w-full flex-col gap-1.5 text-left">
          <p className="text-muted-foreground text-sm">{t('player.solo.upNext')}</p>
          <QuizLine quiz={next} className="border-primary ring-primary ring-1" />
        </div>
      ) : (
        <ol className="mt-2 flex w-full flex-col gap-2 text-left">
          {run.quizzes.map((quiz, i) => (
            <li key={quiz.id}>
              <QuizLine quiz={quiz} facts={false}>
                <span className="font-semibold tabular-nums">{scores[i]}</span>
              </QuizLine>
            </li>
          ))}
        </ol>
      )}
      {error ? <p className="text-destructive">{error}</p> : null}
      <div className="mt-auto flex w-full flex-col gap-2 pt-4">
        <Button type="button" size="lg" disabled={busy} onClick={next ? onNext : onAgain}>
          {next ? <Play className="size-4 fill-current" /> : <RotateCcw className="size-4" />}
          {t(next ? 'player.solo.next' : 'player.solo.again')}
        </Button>
        <Link to={home} className={cn(buttonVariants({ variant: 'outline' }), 'w-full')}>
          {t(
            next
              ? 'player.solo.stop'
              : home === '/'
                ? 'player.solo.home'
                : 'player.solo.backToSelections',
          )}
        </Link>
      </div>
    </div>
  );
}
