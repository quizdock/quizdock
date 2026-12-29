import { NotFoundException } from '@nestjs/common';
import { type Prisma, QuizStatus } from '@prisma/client';
import type { PrismaService } from '../prisma/prisma.service';

/** Who the shipped samples belong to: an account nobody signs in to. */
export const SAMPLES_SUBJECT = 'system:samples';

/** Left out where an administrator looks at the hosts' quizzes: the shipped samples of the home page. */
export const OF_A_HOST: Prisma.QuizWhereInput = {
  owner: { oidcSubject: { not: SAMPLES_SUBJECT } },
};

/** What a host reads: their quizzes, and those shared with the instance (not archived). */
export function readableBy(userId: string): Prisma.QuizWhereInput {
  return { OR: [{ ownerId: userId }, { shared: true, status: { not: QuizStatus.archived } }] };
}

/**
 * Checks that quiz `id` is within reach, else 404 `quiz.not_found` (never 403:
 * someone else's quiz is not even said to exist). `ownerId` undefined reaches
 * every quiz (a manager's scope).
 */
export async function requireQuiz(
  prisma: PrismaService,
  id: string,
  ownerId: string | undefined,
): Promise<void> {
  const quiz = await prisma.quiz.findFirst({ where: { id, ownerId }, select: { id: true } });
  if (!quiz) throw new NotFoundException('quiz.not_found');
}
