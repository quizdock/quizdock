import { createHash } from 'node:crypto';
import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { sniffMedia } from '@quiz-dock/contracts';
import { strToU8, zipSync, type Zippable } from 'fflate';
import { PrismaService } from '../prisma/prisma.service';
import { freeSlug, slugify } from '../quizzes/portable/quiz-bundle';
import { QuizPortableService } from '../quizzes/portable/quiz-portable.service';
import { readableBy } from '../quizzes/quiz-access';
import type { SelectionPublicationDto } from './dto/selection-publication.dto';

/** The largest picture the store's action takes: over it, the selection would go without. */
export const PREVIEW_MAX_BYTES = 500 * 1024;

/** A quiz's id in a community store; not one of this server's (`local:…`, `sample:…`). */
const STORE_ID_RE = /^[^/:\s]+(:\d+)?(\/[^/\s]+){2,}$/;

/** What the author answers when the file is made. */
export interface SelectionExport {
  /** The language they wrote its name and description in. */
  language: string;
  /** The quizzes they changed, but for which the selection names the store's version. */
  fromStore: string[];
  /** Its own picture, reduced: WebP. */
  preview?: Buffer;
}

/**
 * Publishing a selection (SPECIFICATIONS-STORE-SELECTIONS §6): a list of references to its quizzes,
 * never a copy of them. A quiz deposited in the same collection is named by its short name
 * (`./ports`), one from another collection by its id in the store.
 */
@Injectable()
export class SelectionPublicationService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly portable: QuizPortableService,
  ) {}

  /** How each of its quizzes can be named, for its owner to settle those that cannot yet. */
  async report(id: string, ownerId: string): Promise<SelectionPublicationDto> {
    const { selection, lines } = await this.read(id, ownerId);
    return {
      publishedAt: selection.communityAt?.toISOString() ?? null,
      quizzes: lines.map((line) => line.quiz),
    };
  }

  /**
   * The file to deposit in one's collection, `<slug>.quizdock-selection.zip`. Its number moves when
   * it says something else than the last one made: made again as it was, it is the same version.
   */
  async export(
    id: string,
    ownerId: string,
    { language, fromStore, preview }: SelectionExport,
  ): Promise<{ filename: string; zip: Buffer }> {
    if (preview && !isPreview(preview)) throw new BadRequestException('publication.preview');
    const { selection, lines } = await this.read(id, ownerId);
    const quizzes = lines.map(({ quiz: { quizId, store, changed, slug }, mode, autoStart }) => {
      const quiz = store && (!changed || fromStore.includes(quizId)) ? store : slug && `./${slug}`;
      if (!quiz) throw new BadRequestException('publication.quiz_unpublished');
      return { quiz, mode, autoStart };
    });
    if (quizzes.length === 0) throw new BadRequestException('publication.selection_empty');
    const said = {
      name: selection.name,
      description: selection.description,
      language,
      // Two copies of one quiz are one in the store: named once.
      quizzes: quizzes.filter((q, i) => quizzes.findIndex((other) => other.quiz === q.quiz) === i),
    };
    const sha256 = createHash('sha256')
      .update(JSON.stringify(said))
      .update(preview ?? '')
      .digest('hex');
    const same = selection.communityAt !== null && selection.communitySha256 === sha256;
    const { slug, revision, communityAt } = await this.prisma.selection.update({
      where: { id },
      data: {
        slug: selection.slug ?? (await this.slugFor(ownerId, selection.name)),
        ...(same
          ? {}
          : { revision: { increment: 1 }, communityAt: new Date(), communitySha256: sha256 }),
        updatedAt: selection.updatedAt,
      },
    });
    const { quizzes: named, ...words } = said;
    const manifest = {
      format: 'quizdock/selection',
      version: 1,
      slug,
      revision,
      ...words,
      updatedAt: communityAt!.toISOString(),
      quizzes: named,
    };
    const files: Zippable = { 'selection.json': strToU8(`${JSON.stringify(manifest, null, 2)}\n`) };
    if (preview) files['preview.webp'] = [new Uint8Array(preview), { level: 0 }];
    return {
      filename: `${slug}.quizdock-selection.zip`,
      zip: Buffer.from(zipSync(files, { level: 6 })),
    };
  }

  /** The selection, and its quizzes the owner may read, as everywhere. */
  private async read(id: string, ownerId: string) {
    const selection = await this.prisma.selection.findFirst({
      where: { id, ownerId },
      include: {
        items: {
          where: { quiz: readableBy(ownerId) },
          orderBy: { orderIndex: 'asc' },
          include: {
            quiz: {
              select: {
                id: true,
                ownerId: true,
                title: true,
                language: true,
                coverMediaId: true,
                slug: true,
                communityAt: true,
                storeSource: true,
                importFingerprint: true,
              },
            },
          },
        },
      },
    });
    if (!selection) throw new NotFoundException('selection.not_found');
    const lines = await Promise.all(
      selection.items.map(async ({ quiz, mode, autoStart }) => {
        const store =
          quiz.storeSource && STORE_ID_RE.test(quiz.storeSource) ? quiz.storeSource : null;
        const own = quiz.ownerId === ownerId;
        return {
          quiz: {
            quizId: quiz.id,
            title: quiz.title,
            language: quiz.language,
            coverMediaId: quiz.coverMediaId,
            own,
            store,
            changed: store !== null && !(await this.portable.isUntouched(quiz)),
            slug: own && quiz.communityAt ? quiz.slug : null,
          },
          mode,
          autoStart,
        };
      }),
    );
    return { selection, lines };
  }

  /** A short name none of the host's other selections has: it would replace theirs in the collection. */
  private async slugFor(ownerId: string, name: string): Promise<string> {
    const others = await this.prisma.selection.findMany({
      where: { ownerId, slug: { not: null } },
      select: { slug: true },
    });
    return freeSlug(slugify(name) || 'selection', new Set(others.map((s) => s.slug!)));
  }
}

function isPreview(bytes: Buffer): boolean {
  const sniffed = sniffMedia(bytes, 'image');
  return bytes.length <= PREVIEW_MAX_BYTES && sniffed.ok && sniffed.mime === 'image/webp';
}
