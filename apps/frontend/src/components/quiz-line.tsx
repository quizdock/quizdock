import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import type { RunQuiz } from '@/lib/solo-run';
import { cn } from '@/lib/utils';
import { SoloCover, soloFacts } from './solo-quizzes';

/** A quiz of a selection played alone, on one line: its cover, its title, what it holds. */
export function QuizLine({
  quiz,
  facts = true,
  className,
  children,
}: {
  quiz: RunQuiz;
  facts?: boolean;
  className?: string;
  /** At its end: its place, its score. */
  children?: ReactNode;
}) {
  const { t } = useTranslation(['auth', 'dashboard']);
  return (
    <span
      className={cn('bg-card flex items-center gap-3 rounded-lg border p-2 text-sm', className)}
    >
      <SoloCover
        language={quiz.language}
        coverMediaId={quiz.coverMediaId}
        className="aspect-video w-20 shrink-0 rounded-md"
      />
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="truncate font-semibold">{quiz.title}</span>
        {facts ? (
          <span className="text-muted-foreground text-xs">
            {soloFacts(t, { ...quiz, durationS: quiz.durationS ?? 0 })}
          </span>
        ) : null}
      </span>
      {children}
    </span>
  );
}
