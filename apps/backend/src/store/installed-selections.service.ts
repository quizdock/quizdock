import { createHash } from 'node:crypto';
import { ConflictException, Injectable, Logger } from '@nestjs/common';
import { MediaService } from '../media/media.service';
import { PrismaService } from '../prisma/prisma.service';
import { CommunityService } from './community/community.service';
import type { InstalledSelection, SelectionInstall } from './dto/store-selection.dto';
import { InstalledService } from './installed.service';

/** What a selection says, as one hash: whether its host changed it since it was installed. */
export function selectionFingerprint(selection: {
  name: string;
  description: string | null;
  coverMediaId: string | null;
  items: { quizId: string; mode: string; autoStart: boolean }[];
}): string {
  const { name, description, coverMediaId, items } = selection;
  const said = [name, description, coverMediaId, items.map((i) => [i.quizId, i.mode, i.autoStart])];
  return createHash('sha256').update(JSON.stringify(said)).digest('hex');
}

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
  ) {}

  /** The last one installed of each. */
  async list(ownerId: string): Promise<InstalledSelection[]> {
    const rows = await this.prisma.selection.findMany({
      where: { ownerId, storeSource: { not: null } },
      select: { id: true, storeSource: true, storeVersion: true },
      orderBy: { createdAt: 'asc' },
    });
    const bySource = new Map(
      rows.map(({ id, storeSource, storeVersion }) => [
        storeSource!,
        { source: storeSource!, selectionId: id, version: storeVersion },
      ]),
    );
    return [...bySource.values()];
  }

  /**
   * Makes the store's selection one of the host's, of its quizzes they have by now, theirs as
   * they are, changed or not. Those they lack are left out and named: not found, or a download
   * that failed. The one already there is given back, unless `another` is asked for.
   */
  async install(ownerId: string, key: string, another = false): Promise<SelectionInstall> {
    const selection = await this.community.selection(key);
    const copies = new Map((await this.quizzes.list(ownerId)).map((q) => [q.source, q.quizId]));
    const missing = selection.quizzes.map((q) => q.id).filter((id) => !copies.has(id));
    if (!another) {
      const there = (await this.list(ownerId)).find((s) => s.source === selection.id);
      if (there) return { selectionId: there.selectionId, missing };
    }
    const items = selection.quizzes.flatMap(({ id, mode, autoStart }) => {
      const quizId = copies.get(id);
      return quizId ? [{ quizId, mode, autoStart }] : [];
    });
    if (items.length === 0) throw new ConflictException('store.selection_empty');
    const says = {
      name: selection.name,
      description: selection.description,
      coverMediaId: selection.picture ? await this.pictureOf(ownerId, key) : null,
    };
    const { id } = await this.prisma.selection.create({
      data: {
        ownerId,
        ...says,
        storeSource: selection.id,
        storeVersion: selection.version,
        importFingerprint: selectionFingerprint({ ...says, items }),
        items: { create: items.map((item, orderIndex) => ({ ...item, orderIndex })) },
      },
      select: { id: true },
    });
    return { selectionId: id, missing };
  }

  /** Its author's picture, kept as a media of the host's; null without it, the fan stands in. */
  private async pictureOf(ownerId: string, key: string): Promise<string | null> {
    try {
      const { bytes, mime } = await this.community.readPicture(key);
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
