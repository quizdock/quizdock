import { ConflictException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { Prisma, QuizStatus } from '@prisma/client';
import { readLanguage } from '@quiz-dock/contracts';
import { MediaService } from '../media/media.service';
import { PrismaService } from '../prisma/prisma.service';
import type { z } from 'zod';
import type { communitySelectionSchema } from './community/community.dto';
import { CommunityService } from './community/community.service';
import type {
  InstalledSelection,
  SelectionCopy,
  SelectionInstall,
} from './dto/store-selection.dto';
import { InstalledService } from './installed.service';
import { LocalSelectionsService } from './local-selections.service';
import { selectionFingerprint } from './selection-fingerprint';

/** What installing asks of a store of selections. */
interface SelectionStore {
  selection(key: string): Promise<z.infer<typeof communitySelectionSchema>>;
  readPicture(key: string): Promise<{ bytes: Buffer; mime: string }>;
}

/** Whether the store went back, both numbers known: a stale index, a former file put back. */
const isOlder = (store: number | null, held: number | null) =>
  store !== null && held !== null && store < held;

const WITH_QUIZZES = {
  items: {
    orderBy: { orderIndex: 'asc' },
    include: {
      quiz: {
        select: {
          title: true,
          status: true,
          storeSource: true,
          storeVersion: true,
          storeRevision: true,
        },
      },
    },
  },
} satisfies Prisma.SelectionInclude;

/**
 * The store's selections a host has (SPECIFICATIONS-STORE-SELECTIONS §4). A selection holds no
 * quiz: its quizzes are installed first, one by one, as any other; this puts them in a list.
 */
@Injectable()
export class InstalledSelectionsService {
  private readonly logger = new Logger(InstalledSelectionsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly media: MediaService,
    private readonly community: CommunityService,
    private readonly quizzes: InstalledService,
    private readonly local: LocalSelectionsService,
  ) {}

  /** The last one installed of each, and those they published here, as their own. */
  async list(ownerId: string): Promise<InstalledSelection[]> {
    const rows = await this.prisma.selection.findMany({
      where: { ownerId, OR: [{ storeSource: { not: null } }, { publicationId: { not: null } }] },
      include: WITH_QUIZZES,
      orderBy: { createdAt: 'asc' },
    });
    const bySource = new Map<string, InstalledSelection>();
    const add = async (row: (typeof rows)[number], source: string, own: boolean) => {
      const quizzes = row.items.map(async ({ quizId, quiz }) => ({
        quizId,
        title: quiz.title,
        source: quiz.storeSource && (await this.community.addressOf(quiz.storeSource, 'quiz')),
        version: quiz.status === QuizStatus.archived ? null : quiz.storeVersion,
        revision: quiz.status === QuizStatus.archived ? null : quiz.storeRevision,
      }));
      bySource.set(source, {
        source,
        selectionId: row.id,
        own,
        version: own ? null : row.storeVersion,
        revision: own ? null : row.storeRevision,
        changed: !own && selectionFingerprint(row) !== row.importFingerprint,
        quizzes: await Promise.all(quizzes),
      });
    };
    for (const row of rows)
      if (row.storeSource)
        await add(row, await this.community.addressOf(row.storeSource, 'selection'), false);
    for (const row of rows)
      if (row.publicationId) await add(row, `local:${row.publicationId}`, true);
    return [...bySource.values()];
  }

  /**
   * The quizzes of the store's selection the host has, with what decides of their update: looked
   * at in full, so asked for only when one of them has a new version.
   */
  async copies(ownerId: string, key: string): Promise<SelectionCopy[]> {
    const { id, quizzes } = await this.storeOf(key).selection(key);
    const there = await this.installed(ownerId, id);
    const copies = await this.copiesOf(ownerId, there);
    const found = quizzes.flatMap(({ id: source }) => {
      const quizId = copies.get(source);
      return quizId ? [{ source, quizId }] : [];
    });
    const quizIds = found.map(({ quizId }) => quizId);
    const [changed, elsewhere] = await Promise.all([
      this.quizzes.changedAmong(ownerId, quizIds),
      this.prisma.selectionItem.findMany({
        where: {
          quizId: { in: quizIds },
          selection: { ownerId, ...(there ? { id: { not: there.selectionId } } : {}) },
        },
        select: { quizId: true, selection: { select: { name: true } } },
        orderBy: { selection: { name: 'asc' } },
      }),
    ]);
    return found.map(({ source, quizId }) => ({
      source,
      quizId,
      changed: changed.has(quizId),
      alsoIn: elsewhere.filter((i) => i.quizId === quizId).map((i) => i.selection.name),
    }));
  }

  /**
   * Makes the store's selection one of the host's, of its quizzes they have by now, theirs as
   * they are, changed or not. Those they lack are left out and named: not found, or a download
   * that failed. The one already there is given back, unless `another` is asked for.
   */
  async install(ownerId: string, key: string, another = false): Promise<SelectionInstall> {
    const selection = await this.storeOf(key).selection(key);
    const there = another ? undefined : await this.installed(ownerId, selection.id);
    const { items, missing } = await this.linesFor(ownerId, selection, there);
    if (there) return { selectionId: there.selectionId, missing };
    if (items.length === 0) throw new ConflictException('store.selection_empty');
    const says = {
      name: selection.name,
      description: selection.description,
      language: readLanguage(selection.language),
      coverMediaId: selection.picture ? await this.pictureOf(ownerId, key) : null,
    };
    const { id } = await this.prisma.selection.create({
      data: {
        ownerId,
        ...says,
        storeSource: selection.id,
        storeVersion: selection.version,
        storeRevision: selection.revision,
        importFingerprint: selectionFingerprint({ ...says, items }),
        items: { create: items.map((item, orderIndex) => ({ ...item, orderIndex })) },
      },
      select: { id: true },
    });
    return { selectionId: id, missing };
  }

  /**
   * Brings the host's selection to what the store says now, of the quizzes they have by then: the
   * last step of an update. A quiz its author took out leaves the list, not the host's quizzes.
   * Never over the host's changes (`store.selection_changed`), those made meanwhile included,
   * nor to an older version (`store.no_newer`).
   */
  async update(ownerId: string, key: string): Promise<SelectionInstall> {
    const selection = await this.storeOf(key).selection(key);
    const there = await this.installed(ownerId, selection.id);
    if (!there || there.own) throw new NotFoundException('selection.not_found');
    if (isOlder(selection.revision, there.revision)) throw new ConflictException('store.no_newer');
    if (there.changed) throw new ConflictException('store.selection_changed');
    const { items, missing } = await this.linesFor(ownerId, selection, there);
    if (items.length === 0) throw new ConflictException('store.selection_empty');
    const { selectionId } = there;
    const picture = selection.picture ? await this.pictureOf(ownerId, key) : null;
    let unused = picture;
    try {
      unused = await this.prisma.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT 1 FROM "selection" WHERE "id" = ${selectionId} FOR UPDATE`;
        const held = await tx.selection.findUnique({
          where: { id: selectionId },
          include: WITH_QUIZZES,
        });
        if (!held) throw new NotFoundException('selection.not_found');
        if (selectionFingerprint(held) !== held.importFingerprint)
          throw new ConflictException('store.selection_changed');
        const says = {
          name: selection.name,
          description: selection.description,
          language: readLanguage(selection.language),
          // One that could not be read is no reason to lose the one there.
          coverMediaId: selection.picture ? (picture ?? held.coverMediaId) : null,
        };
        await tx.selectionItem.deleteMany({ where: { selectionId } });
        await tx.selection.update({
          where: { id: selectionId },
          data: {
            ...says,
            storeVersion: selection.version,
            storeRevision: selection.revision,
            importFingerprint: selectionFingerprint({ ...says, items }),
            items: { create: items.map((item, orderIndex) => ({ ...item, orderIndex })) },
          },
        });
        return held.coverMediaId === says.coverMediaId ? null : held.coverMediaId;
      });
    } finally {
      await this.media.releaseUnused([unused]);
    }
    return { selectionId, missing };
  }

  /** The store a selection of this key is in: this server's, or a community one. */
  private storeOf(key: string): SelectionStore {
    return this.local.holds(key) ? this.local : this.community;
  }

  private async installed(ownerId: string, source: string) {
    return (await this.list(ownerId)).find((selection) => selection.source === source);
  }

  /** The host's quizzes by their ids in the store: of several copies, the one their selection holds. */
  private async copiesOf(ownerId: string, there?: InstalledSelection) {
    const copies = new Map((await this.quizzes.list(ownerId)).map((q) => [q.source, q.quizId]));
    for (const { source, quizId } of there?.quizzes ?? []) if (source) copies.set(source, quizId);
    return copies;
  }

  /** The lines of the store's selection the host's quizzes make, and the ids of those they lack. */
  private async linesFor(
    ownerId: string,
    { quizzes }: Awaited<ReturnType<SelectionStore['selection']>>,
    there?: InstalledSelection,
  ) {
    const copies = await this.copiesOf(ownerId, there);
    return {
      items: quizzes.flatMap(({ id, mode, autoStart }) => {
        const quizId = copies.get(id);
        return quizId ? [{ quizId, mode, autoStart }] : [];
      }),
      missing: quizzes.map((q) => q.id).filter((id) => !copies.has(id)),
    };
  }

  /** Its author's picture, kept as a media of the host's; null without it, the fan stands in. */
  private async pictureOf(ownerId: string, key: string): Promise<string | null> {
    try {
      const { bytes, mime } = await this.storeOf(key).readPicture(key);
      const { mediaId } = await this.media.upload(ownerId, {
        buffer: bytes,
        mimetype: mime,
        size: bytes.length,
        originalname: undefined,
      });
      return mediaId;
    } catch (err) {
      this.logger.warn(`A selection's picture was not kept: ${String(err)}`);
      return null;
    }
  }
}
