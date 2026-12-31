import { createHash } from 'node:crypto';
import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { QuizStatus, type User } from '@prisma/client';
import { sniffMedia, storeDetailsMissing } from '@quiz-dock/contracts';
import { strToU8, zipSync, type Zippable } from 'fflate';
import { ulid } from 'ulid';
import { isDemoMode } from '../demo/demo.config';
import { PrismaService } from '../prisma/prisma.service';
import { freeSlug, slugify } from '../quizzes/portable/quiz-bundle';
import { languageOf } from '../selections/selection-access';
import { QuizPortableService } from '../quizzes/portable/quiz-portable.service';
import { readableBy } from '../quizzes/quiz-access';
import { collectionReadme, README } from './collection-readme';
import { CommunityService, STORE_ADDRESS_RE } from './community/community.service';
import type { LocalPublicationDto, SelectionPublicationDto } from './dto/selection-publication.dto';
import { LocalSelectionsService } from './local-selections.service';
import { selectionFingerprint } from './selection-fingerprint';
import { StoreService } from './store.service';

/** The largest picture the store's action takes: over it, the selection would go without. */
export const PREVIEW_MAX_BYTES = 500 * 1024;

/** What the author answers when it is published. */
export interface SelectionExport {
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
    private readonly store: StoreService,
    private readonly local: LocalSelectionsService,
    private readonly community: CommunityService,
  ) {}

  /** Where it is, and how each of its quizzes can be named, for its owner to settle those that cannot yet. */
  async report(id: string, ownerId: string): Promise<SelectionPublicationDto> {
    const { selection, lines, fingerprint } = await this.read(id, ownerId);
    const { publicationId, communityAt, communitySha256, slug } = selection;
    const entry = publicationId ? await this.local.find(publicationId) : undefined;
    return {
      local: entry ? { entryId: entry.id, changed: entry.fingerprint !== fingerprint } : null,
      community:
        communityAt && slug
          ? { at: communityAt.toISOString(), slug, changed: communitySha256 !== fingerprint }
          : null,
      quizzes: lines.map((line) => line.quiz),
    };
  }

  /**
   * Publishes it in this server's store (§3), with its owner's quizzes that are not there yet: first
   * looked at together, so that one that cannot be leaves everything as it was. Its number moves when
   * it says something else than the entry in place.
   */
  async publishHere(
    id: string,
    user: Pick<User, 'id' | 'displayName' | 'oidcSubject'>,
    { fromStore, preview }: SelectionExport,
  ): Promise<LocalPublicationDto> {
    if (isDemoMode()) throw new ForbiddenException('store.demo_disabled');
    checkPreview(preview);
    const { selection, lines, fingerprint } = await this.read(id, user.id);
    const named = lines.map(({ quiz, mode, autoStart }) => {
      const known = fromStoreId(quiz, fromStore) ?? (quiz.here && `local:${quiz.here}`);
      if (!known && !quiz.own) throw new BadRequestException('publication.quiz_theirs');
      if (!known && quiz.missing.length > 0)
        throw new BadRequestException(
          quiz.missing.includes('not_ready') ? 'store.not_ready' : 'store.details_required',
        );
      return { known, quizId: quiz.quizId, mode, autoStart };
    });
    if (named.length === 0) throw new BadRequestException('publication.selection_empty');
    let quizzesPublished = 0;
    const quizzes = [];
    for (const { known, quizId, mode, autoStart } of named) {
      if (!known) quizzesPublished += 1;
      const quiz = known ?? `local:${(await this.store.share(user, quizId)).id}`;
      quizzes.push({ id: quiz, mode, autoStart });
    }
    const said = {
      name: selection.name,
      description: selection.description,
      language: languageOf(
        selection,
        lines.map(({ quiz }) => quiz),
      ),
      quizzes: once(quizzes),
    };
    const sha256 = hashOf(said, preview);
    const entryId = selection.publicationId ?? ulid();
    const there = await this.local.find(entryId);
    const same = there?.sha256 === sha256;
    const { revision } = await this.prisma.selection.update({
      where: { id },
      data: {
        publicationId: entryId,
        ...(same ? {} : { revision: { increment: 1 } }),
        updatedAt: selection.updatedAt,
      },
    });
    await this.local.put(
      {
        id: entryId,
        ...said,
        author: { name: user.displayName, subject: user.oidcSubject },
        revision: same ? there.revision : revision,
        sha256,
        fingerprint,
        sharedAt: same ? there.sharedAt : new Date().toISOString(),
        picture: preview !== undefined,
      },
      preview,
    );
    return { entryId, quizzesPublished };
  }

  /**
   * The file to deposit in one's collection, `<slug>.quizdock-selection.zip`. Its number moves once
   * the selection changed since the last one: made again as it was, it is the same version.
   */
  async export(
    id: string,
    ownerId: string,
    { fromStore, preview }: SelectionExport,
  ): Promise<{ filename: string; zip: Buffer }> {
    checkPreview(preview);
    const { selection, lines, fingerprint } = await this.read(id, ownerId);
    const quizzes = lines.map(({ quiz: line, mode, autoStart }) => {
      const quiz = fromStoreId(line, fromStore) ?? (line.slug && `./${line.slug}`);
      if (!quiz) throw new BadRequestException('publication.quiz_unpublished');
      return { id: quiz, mode, autoStart };
    });
    if (quizzes.length === 0) throw new BadRequestException('publication.selection_empty');
    const same = selection.communityAt !== null && selection.communitySha256 === fingerprint;
    const { slug, revision, communityAt } = await this.prisma.selection.update({
      where: { id },
      data: {
        slug: selection.slug ?? (await this.slugFor(ownerId, selection.name)),
        ...(same
          ? {}
          : { revision: { increment: 1 }, communityAt: new Date(), communitySha256: fingerprint }),
        updatedAt: selection.updatedAt,
      },
    });
    const manifest = {
      format: 'quizdock/selection',
      version: 1,
      slug,
      revision,
      name: selection.name,
      description: selection.description,
      language: languageOf(
        selection,
        lines.map(({ quiz }) => quiz),
      ),
      updatedAt: communityAt!.toISOString(),
      quizzes: once(quizzes).map(({ id: quiz, ...line }) => ({ quiz, ...line })),
    };
    const files: Zippable = {
      'selection.json': strToU8(`${JSON.stringify(manifest, null, 2)}\n`),
      [README]: collectionReadme({
        title: selection.name,
        description: selection.description,
        quizzes: lines.map(({ quiz }) => quiz.title),
      }),
    };
    if (preview) files['preview.webp'] = [new Uint8Array(preview), { level: 0 }];
    return {
      filename: `${slug}.quizdock-selection.zip`,
      zip: Buffer.from(zipSync(files, { level: 6 })),
    };
  }

  /** No longer in the community store as far as this server knows: the folder in the collection is its author's to remove. */
  async forget(id: string, ownerId: string): Promise<void> {
    const { count } = await this.prisma.selection.updateMany({
      where: { id, ownerId },
      data: { communityAt: null, communitySha256: null },
    });
    if (count === 0) throw new NotFoundException('selection.not_found');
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
                status: true,
                license: true,
                domain: true,
                audience: true,
                difficulty: true,
                slug: true,
                communityAt: true,
                publicationId: true,
                storeSource: true,
                importFingerprint: true,
              },
            },
          },
        },
      },
    });
    if (!selection) throw new NotFoundException('selection.not_found');
    const entries = await this.store.entryIds();
    const lines = await Promise.all(
      selection.items.map(async ({ quiz, mode, autoStart }) => {
        const source = quiz.storeSource;
        // Not one of this server's (`local:…`, `sample:…`).
        const store =
          source && STORE_ADDRESS_RE.test(source)
            ? await this.community.addressOf(source, 'quiz', true)
            : null;
        const own = quiz.ownerId === ownerId;
        const untouched = source !== null && (await this.portable.isUntouched(quiz));
        // Published here by its owner; or a copy of one that is, left as it was.
        const copied =
          untouched && source.startsWith('local:') ? source.slice('local:'.length) : null;
        const here = [quiz.publicationId, copied].find((entry) => entry && entries.has(entry));
        return {
          quiz: {
            quizId: quiz.id,
            title: quiz.title,
            language: quiz.language,
            coverMediaId: quiz.coverMediaId,
            own,
            store,
            changed: store !== null && !untouched,
            slug: own && quiz.communityAt ? quiz.slug : null,
            here: here ?? null,
            missing: own
              ? [
                  ...(quiz.status === QuizStatus.ready ? [] : ['not_ready' as const]),
                  ...storeDetailsMissing(quiz),
                ]
              : [],
          },
          mode: mode === 'auto' ? ('auto' as const) : ('manual' as const),
          autoStart,
        };
      }),
    );
    return { selection, lines, fingerprint: selectionFingerprint(selection) };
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

type Named = Pick<SelectionPublicationDto['quizzes'][number], 'quizId' | 'store' | 'changed'>;

/** The quiz's id in the community store, when that is the version the selection names. */
const fromStoreId = ({ quizId, store, changed }: Named, chosen: string[]): string | null =>
  store && (!changed || chosen.includes(quizId)) ? store : null;

/** Two copies of one quiz are one in a store: named once. */
const once = <T extends { id: string }>(lines: T[]): T[] =>
  lines.filter((line, i) => lines.findIndex((other) => other.id === line.id) === i);

const hashOf = (said: object, preview?: Buffer): string =>
  createHash('sha256')
    .update(JSON.stringify(said))
    .update(preview ?? '')
    .digest('hex');

function checkPreview(bytes: Buffer | undefined): void {
  if (!bytes) return;
  const sniffed = sniffMedia(bytes, 'image');
  if (bytes.length > PREVIEW_MAX_BYTES || !sniffed.ok || sniffed.mime !== 'image/webp')
    throw new BadRequestException('publication.preview');
}
