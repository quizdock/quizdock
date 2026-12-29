import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { type Quiz, QuizStatus } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { QuizPortableService } from '../quizzes/portable/quiz-portable.service';
import { CommunityService } from './community/community.service';
import type { InstalledQuiz } from './dto/store-entry.dto';
import { StoreService } from './store.service';

/** What a host has of the store already, wherever it comes from: said by the store, kept up to date on request. */
@Injectable()
export class InstalledService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly portable: QuizPortableService,
    private readonly store: StoreService,
    private readonly community: CommunityService,
  ) {}

  /** The copies they installed, not archived, the last one of each, and their own quizzes published here. */
  async list(ownerId: string): Promise<InstalledQuiz[]> {
    const quizzes = await this.prisma.quiz.findMany({
      where: {
        ownerId,
        status: { not: QuizStatus.archived },
        OR: [{ storeSource: { not: null } }, { publicationId: { not: null } }],
      },
      select: { id: true, storeSource: true, storeVersion: true, publicationId: true },
      orderBy: { createdAt: 'asc' },
    });
    const bySource = new Map<string, InstalledQuiz>();
    for (const { id, storeSource: source, storeVersion: version } of quizzes)
      if (source) bySource.set(source, { source, quizId: id, own: false, version });
    for (const { id, publicationId } of quizzes) {
      const source = `local:${publicationId}`;
      if (publicationId) bySource.set(source, { source, quizId: id, own: true, version: null });
    }
    return [...bySource.values()];
  }

  /**
   * Puts the version the store holds in the place of an installed one: the quiz stays the same,
   * its selections and past sessions with it. Never over its owner's changes: `store.copy_changed`,
   * and nothing is touched.
   */
  async update(ownerId: string, quizId: string): Promise<Quiz> {
    const quiz = await this.prisma.quiz.findFirst({
      where: { id: quizId, ownerId, status: { not: QuizStatus.archived } },
      select: { id: true, storeSource: true, importFingerprint: true },
    });
    if (!quiz) throw new NotFoundException('quiz.not_found');
    const take = await this.sourceOf(quiz.storeSource);
    if (!take) throw new NotFoundException('store.entry_not_found');
    if (!(await this.portable.isUntouched(quiz))) throw new ConflictException('store.copy_changed');
    // Taken whole first: a download that fails, a file refused, leave the quiz as it was.
    const fresh = await take(ownerId);
    return this.portable.replaceContent(ownerId, quizId, fresh.id);
  }

  /**
   * Where a quiz is taken from now: a host's in the local store; any other by its id, from the
   * community store or from those shipped with the application, the newer one when both have it
   * and say it (as `catalogueOf` shows it), else the published one.
   */
  private async sourceOf(source: string | null) {
    if (!source) return null;
    const here = (id: string) => (ownerId: string) => this.store.take(ownerId, id, true);
    if (source.startsWith('local:')) return here(source.slice('local:'.length));
    const [published, shipped] = await Promise.all([
      this.community.find(source),
      this.store.shipped(source),
    ]);
    if (published && !(shipped && shipped.revision > (published.revision ?? Infinity)))
      return (ownerId: string) => this.community.take(ownerId, published.key, true);
    return shipped && here(shipped.id);
  }
}
