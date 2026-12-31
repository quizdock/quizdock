import { useQuizzesControllerGet } from '../api/generated/quizzes/quizzes';

/** Which quiz a page about it is about. */
export function QuizName({ quizId }: { quizId: string }) {
  const { data } = useQuizzesControllerGet(quizId);
  return data ? <p>{data.data.title}</p> : null;
}
