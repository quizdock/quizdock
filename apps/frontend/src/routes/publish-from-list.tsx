import { useEffect } from 'react';
import { LoadFailed } from '@/components/ui/loading';
import { Notice } from '@/components/ui/notice';
import type { QuizDetailDto } from '../api/generated/model';
import { useQuizzesControllerGet } from '../api/generated/quizzes/quizzes';
import { usePublish } from './use-publish';

/**
 * The *Publish* window of a quiz of the host's, opened from a list (My quizzes, the store once
 * it is installed) as from its editor. What it does after the window closes is said here, above
 * the list; `onClose` once there is nothing left to say.
 */
export function PublishFromList({ quizId, onClose }: { quizId: string; onClose: () => void }) {
  const { data, error } = useQuizzesControllerGet(quizId);
  if (error) return <LoadFailed error={error} />;
  return data?.status === 200 ? <Publisher quiz={data.data} onClose={onClose} /> : null;
}

function Publisher({ quiz, onClose }: { quiz: QuizDetailDto; onClose: () => void }) {
  const { idle, status, dialogs } = usePublish(quiz, { opened: true });
  useEffect(() => {
    if (idle) onClose();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [idle]);
  return (
    <>
      {status ? (
        <Notice tone="info">
          <span className="font-semibold">{quiz.title}</span>
          {status}
        </Notice>
      ) : null}
      {dialogs}
    </>
  );
}
