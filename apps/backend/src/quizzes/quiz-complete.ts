import type { Prisma } from '@prisma/client';
import { storedQuestionIssues } from '../questions/question-data';
import { slideIssues } from '../slides/dto/slide-content.schema';
import { quizSteps } from '../steps/step-rows';

/** How many of a quiz's steps (questions and slides) miss something to be played. */
export async function incompleteSteps(
  db: Pick<Prisma.TransactionClient, 'step'>,
  quizId: string,
): Promise<number> {
  const { questions, slides } = await quizSteps(db, quizId);
  return (
    questions.filter((q) => storedQuestionIssues(q).length > 0).length +
    slides.filter((s) => slideIssues({ ...s, blocks: s.blocks as unknown[] }).length > 0).length
  );
}
